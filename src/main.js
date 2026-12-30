import './styles.css';
import {
  STOCK_UNIVERSE,
  SELL_TAX_RATE,
  isLiveDailyMode,
  isValidScenario,
  getHistoryFetchDays,
  getStrategyMeta,
  createEngineState,
  analyzeMarketRegime,
  scoreAllStocks,
  getHoldingSummary,
  getPortfolioSnapshot,
  executeBuy,
  executeSell,
  initLiveDailyAccount,
  initRealBacktest,
  applyLiveQuotesOverlay,
  runLiveDailyCatchUp,
  restoreFromCloudData,
  stepOneBacktestDay,
  runStrategyComparison,
  updateCurrentDayLogAfterManual,
  buildPortfolioDoc,
  serializeTradeDoc,
  serializeDailyLogDoc,
  parseUploadedCSV,
  saveProLocalExtras,
  loadProLocalExtras,
  formatPrice,
  formatVND,
  formatShortVND
} from './engine.js';
import {
  computeTearSheet,
  computeBenchmarksForLog,
  computeFactorLab,
  computeSectorHeatmap,
  computeCorrelationMatrix
} from './quant-analytics.js';
import {
  renderEquityChart,
  renderStockChart,
  renderUnderwaterChart,
  renderRollingChart,
  renderDailyPnlChart,
  renderStrategyCompareChart
} from './charts.js';
import {
  auth,
  signInWithGoogle,
  signOutUser,
  subscribeAuth,
  loadUserAccount,
  saveAccountIncremental,
  replaceFullAccountInCloud
} from './firebase.js';

const state = createEngineState();
const historyCache = new Map();
let activeTab = 'overview';
let selectedSym = 'FPT';
let manualSide = 'BUY';
let subChartMode = 'rsi';
let playTimer = null;
let lastCompareRuns = null;
let lastCompareVnLog = null;
let lastFactorLab = null;

// Chart lifecycle handles
const charts = {
  equity: null,
  stock: null,
  underwater: null,
  rolling: null,
  dailyPnl: null,
  compare: null
};

function destroyChart(key) {
  if (charts[key]) {
    try { charts[key].destroy(); } catch { /* ignore */ }
    charts[key] = null;
  }
}

function getAccountKey() {
  return auth.currentUser?.uid || 'guest';
}

function setSyncStatus(text, tone = 'muted') {
  const el = document.getElementById('sync-status');
  if (!el) return;
  el.textContent = text;
  el.className = `badge ${tone === 'up' ? 'badge-up' : tone === 'down' ? 'badge-down' : 'muted'}`;
}

function priceColorClass(p, ref, ceil, floor) {
  if (!p || !ref) return 'vn-ref';
  if (ceil && p >= ceil) return 'vn-ceil';
  if (floor && p <= floor) return 'vn-floor';
  if (p > ref) return 'vn-up';
  if (p < ref) return 'vn-down';
  return 'vn-ref';
}

function signalBadgeClass(sig) {
  if (sig === 'MUA MẠNH') return 'badge-up';
  if (sig === 'THEO DÕI MUA') return 'badge';
  if (sig === 'YẾU / BÁN') return 'badge-down';
  return 'muted';
}

function heatColor(pct, maxAbs = 8) {
  const v = Math.max(-maxAbs, Math.min(maxAbs, Number(pct || 0)));
  const alpha = (0.12 + (Math.abs(v) / maxAbs) * 0.45).toFixed(2);
  if (v > 0.05) return `rgba(16, 185, 129, ${alpha})`;
  if (v < -0.05) return `rgba(239, 68, 68, ${alpha})`;
  return 'rgba(148, 163, 184, 0.12)';
}

function corrColor(val) {
  const v = Math.max(-1, Math.min(1, Number(val || 0)));
  if (v >= 0.7) return 'rgba(239, 68, 68, 0.42)';
  if (v >= 0.45) return 'rgba(245, 158, 11, 0.28)';
  if (v <= -0.1) return 'rgba(16, 185, 129, 0.30)';
  return 'rgba(148, 163, 184, 0.12)';
}

// =========================================================================
// DATA LOADING & CLOUD SYNC
// =========================================================================
async function fetchRealHistory(days) {
  if (historyCache.has(days)) return historyCache.get(days);
  const res = await fetch(`/api/market-history?days=${days}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Lỗi tải dữ liệu lịch sử HOSE (HTTP ${res.status})`);
  const data = await res.json();
  historyCache.set(days, data);
  return data;
}

async function fetchLiveOverlayOnce() {
  try {
    const res = await fetch('/api/market-live', { cache: 'no-store' });
    if (!res.ok) return false;
    const payload = await res.json();
    if (isLiveDailyMode(state.config.scenario)) {
      applyLiveQuotesOverlay(state, payload);
      renderHeaderAndKpis();
      renderLiveClockPills();
      if (activeTab === 'overview') renderOverview();
      else if (activeTab === 'market') renderMarket();
      else if (activeTab === 'heatmap') renderHeatmapAndRisk();
      else if (activeTab === 'portfolio') renderPortfolio();
    }
    return true;
  } catch (err) {
    console.warn('Live overlay error:', err?.message || err);
    return false;
  }
}

async function persistIncremental(newTrades = [], updatedLogs = []) {
  saveProLocalExtras(getAccountKey(), state);
  const user = auth.currentUser;
  if (!user) return;
  try {
    setSyncStatus('Đang lưu Cloud...', 'muted');
    const pDoc = buildPortfolioDoc(state, user.uid);
    const tDocs = newTrades.map((t) => serializeTradeDoc(t, user.uid));
    const lDocs = updatedLogs.map((l) => serializeDailyLogDoc(l, user.uid));
    await saveAccountIncremental(user.uid, pDoc, tDocs, lDocs);
    setSyncStatus('Đã đồng bộ Cloud', 'up');
  } catch (err) {
    console.error('Cloud save error:', err);
    setSyncStatus('Lỗi lưu Cloud', 'down');
  }
}

async function persistFullReset() {
  saveProLocalExtras(getAccountKey(), state);
  const user = auth.currentUser;
  if (!user) return;
  try {
    setSyncStatus('Đang đồng bộ lại Cloud...', 'muted');
    const pDoc = buildPortfolioDoc(state, user.uid);
    const tDocs = state.trades.map((t) => serializeTradeDoc(t, user.uid));
    const lDocs = state.dailyLog.map((l) => serializeDailyLogDoc(l, user.uid));
    await replaceFullAccountInCloud(user.uid, pDoc, tDocs, lDocs);
    setSyncStatus('Đã đồng bộ Cloud', 'up');
  } catch (err) {
    console.error('Cloud reset error:', err);
    setSyncStatus('Lỗi đồng bộ Cloud', 'down');
  }
}

// =========================================================================
// CONFIG SYNC
// =========================================================================
function syncConfigInputs() {
  const c = state.config;
  document.getElementById('chk-auto-bot').checked = Boolean(c.autoBot);
  document.getElementById('sel-strategy-quick').value = c.strategy;
  document.getElementById('sel-scenario').value = c.scenario;

  document.getElementById('cfg-capital').value = c.initialCapital;
  document.getElementById('cfg-strategy').value = c.strategy;
  document.getElementById('cfg-exec-mode').value = c.execMode || 'next_open';
  document.getElementById('cfg-slippage').value = c.slippageBps ?? 15;
  document.getElementById('cfg-sizing').value = c.sizingMode || 'inv_vol';
  document.getElementById('cfg-risk-trade').value = c.riskPerTradePct ?? 1.25;
  document.getElementById('cfg-sl').value = c.stopLossPct;
  document.getElementById('cfg-tp').value = c.takeProfitPct;
  document.getElementById('cfg-trail').value = c.trailingStopPct;
  document.getElementById('cfg-buy-thresh').value = c.buyThreshold ?? 76;
  document.getElementById('cfg-max-weight').value = c.maxStockWeightPct;
  document.getElementById('cfg-max-pos').value = c.maxPositions;
  document.getElementById('cfg-max-sec-pos').value = c.maxSectorPositions ?? 2;
  document.getElementById('cfg-max-sec-weight').value = c.maxSectorWeightPct ?? 40;
  document.getElementById('cfg-fee').value = c.feeRate;
  document.getElementById('cfg-cash-yield').value = c.cashYieldPct;
  document.getElementById('cfg-vol-target').value = c.volTargetPct ?? 22;
  document.getElementById('cfg-regime').checked = Boolean(c.regimeFilter);
  document.getElementById('cfg-vol-target-on').checked = Boolean(c.volTargetEnabled);
}

function readConfigInputs() {
  const c = state.config;
  c.initialCapital = Math.max(10000000, Math.min(100000000000, Number(document.getElementById('cfg-capital').value) || 500000000));
  c.strategy = document.getElementById('cfg-strategy').value;
  c.execMode = document.getElementById('cfg-exec-mode').value === 'close' ? 'close' : 'next_open';
  c.slippageBps = Math.max(0, Math.min(100, Number(document.getElementById('cfg-slippage').value) || 0));
  c.sizingMode = document.getElementById('cfg-sizing').value;
  c.riskPerTradePct = Math.max(0.4, Math.min(3, Number(document.getElementById('cfg-risk-trade').value) || 1.25));
  c.stopLossPct = Math.max(1, Math.min(30, Number(document.getElementById('cfg-sl').value) || 7));
  c.takeProfitPct = Math.max(2, Math.min(150, Number(document.getElementById('cfg-tp').value) || 18));
  c.trailingStopPct = Math.max(1, Math.min(25, Number(document.getElementById('cfg-trail').value) || 5.5));
  c.buyThreshold = Math.max(50, Math.min(90, Math.trunc(Number(document.getElementById('cfg-buy-thresh').value) || 76)));
  c.maxStockWeightPct = Math.max(5, Math.min(100, Number(document.getElementById('cfg-max-weight').value) || 22));
  c.maxPositions = Math.max(1, Math.min(15, Math.trunc(Number(document.getElementById('cfg-max-pos').value) || 5)));
  c.maxSectorPositions = Math.max(1, Math.min(10, Math.trunc(Number(document.getElementById('cfg-max-sec-pos').value) || 2)));
  c.maxSectorWeightPct = Math.max(15, Math.min(100, Number(document.getElementById('cfg-max-sec-weight').value) || 40));
  c.feeRate = Math.max(0, Math.min(0.02, Number(document.getElementById('cfg-fee').value) ?? 0.0015));
  c.cashYieldPct = Math.max(0, Math.min(15, Number(document.getElementById('cfg-cash-yield').value) || 0));
  c.volTargetPct = Math.max(12, Math.min(45, Number(document.getElementById('cfg-vol-target').value) || 22));
  c.regimeFilter = document.getElementById('cfg-regime').checked;
  c.volTargetEnabled = document.getElementById('cfg-vol-target-on').checked;
  c.autoBot = document.getElementById('chk-auto-bot').checked;
  document.getElementById('sel-strategy-quick').value = c.strategy;
}

// =========================================================================
// RENDERERS
// =========================================================================
function renderLiveClockPills() {
  const live = isLiveDailyMode(state.config.scenario);
  document.getElementById('live-controls').classList.toggle('hidden', !live);
  document.getElementById('backtest-controls').classList.toggle('hidden', live);
  const meta = state.liveMeta;
  if (meta?.clock) {
    document.getElementById('live-phase-label').textContent = `${meta.clock.todayVN} · ${meta.clock.phaseLabel}`;
  }
  const brPill = document.getElementById('live-breadth-pill');
  if (meta?.breadth && (meta.breadth.advances || meta.breadth.declines)) {
    brPill.classList.remove('hidden');
    brPill.innerHTML = `<span class="vn-up">▲${meta.breadth.advances}</span> <span class="vn-ref">■${meta.breadth.noChange}</span> <span class="vn-down">▼${meta.breadth.declines}</span>`;
  } else {
    brPill.classList.add('hidden');
  }
}

function renderHeaderAndKpis() {
  if (!state.vnIndex.length) return;
  const regime = analyzeMarketRegime(state);
  const snap = getPortfolioSnapshot(state);
  const vn = state.vnIndex[state.vnIndex.length - 1];
  const ts = computeTearSheet(state.dailyLog, state.trades, state.config.initialCapital, state.config.cashYieldPct, state.totalCashYield);
  const bm = computeBenchmarksForLog(state);

  const regBadge = document.getElementById('regime-badge');
  regBadge.textContent = regime.label;
  regBadge.className = `badge ${regime.code === 'UPTREND' ? 'badge-up' : regime.code === 'DOWNTREND' ? 'badge-down' : ''}`;

  document.getElementById('hdr-session').textContent = state.customCsvMode
    ? `CSV #${state.dayIndex}`
    : isLiveDailyMode(state.config.scenario)
      ? `Ngày ${state.dayIndex}`
      : `${state.dayIndex}/${state.realTotalDays}`;
  document.getElementById('hdr-date').textContent = vn.dateStr || '--/--/----';
  document.getElementById('hdr-vnindex').textContent = vn.close.toFixed(2);
  const vnChgEl = document.getElementById('hdr-vnindex-chg');
  vnChgEl.textContent = `${vn.chgPct >= 0 ? '+' : ''}${vn.chgPct.toFixed(2)}%`;
  vnChgEl.className = vn.chgPct >= 0 ? 'vn-up' : 'vn-down';

  const cumPnL = snap.nav - state.config.initialCapital;
  const cumPct = state.config.initialCapital > 0 ? (cumPnL / state.config.initialCapital) * 100 : 0;
  const curLog = state.dailyLog[state.dailyLog.length - 1] || { dailyPnL: 0, dailyPct: 0 };

  document.getElementById('kpi-init-cap').textContent = `Vốn ${formatShortVND(state.config.initialCapital)}`;
  document.getElementById('kpi-nav').textContent = formatVND(snap.nav);
  const totalPnlEl = document.getElementById('kpi-total-pnl');
  totalPnlEl.textContent = `${cumPnL >= 0 ? '+' : ''}${formatVND(cumPnL)} (${cumPct >= 0 ? '+' : ''}${cumPct.toFixed(2)}%)`;
  totalPnlEl.className = `kpi-sub ${cumPnL >= 0 ? 'vn-up' : 'vn-down'}`;

  document.getElementById('kpi-exec-badge').textContent = state.config.execMode === 'next_open'
    ? `Open+${state.config.slippageBps}bps`
    : 'Close';
  const dPnlEl = document.getElementById('kpi-daily-pnl');
  dPnlEl.textContent = `${curLog.dailyPnL >= 0 ? '+' : ''}${formatVND(curLog.dailyPnL)}`;
  dPnlEl.className = `kpi-val ${curLog.dailyPnL >= 0 ? 'vn-up' : 'vn-down'}`;
  document.getElementById('kpi-daily-pct').textContent = `${curLog.dailyPct >= 0 ? '+' : ''}${curLog.dailyPct.toFixed(2)}% · ${vn.dateStr}`;

  document.getElementById('kpi-exposure-pct').textContent = `CP: ${snap.exposurePct.toFixed(1)}%`;
  document.getElementById('kpi-cash').textContent = formatVND(snap.cash);
  document.getElementById('kpi-stock-val').textContent = `CP: ${formatShortVND(snap.stockValue)} · Lãi TM: ${formatShortVND(state.totalCashYield || 0)}`;

  document.getElementById('kpi-calmar').textContent = `Cal: ${ts.ready ? ts.calmar.toFixed(2) : '--'}`;
  document.getElementById('kpi-sharpe').textContent = ts.ready ? `${ts.sharpe.toFixed(2)} / ${ts.sortino.toFixed(2)}` : '-- / --';
  document.getElementById('kpi-winrate-sub').textContent = `WR: ${ts.roundTrips.length ? ts.winRatePct.toFixed(1) : '--'}% · PF: ${ts.roundTrips.length ? ts.profitFactor.toFixed(2) : '--'} (${ts.roundTrips.length} RT)`;

  const lastEw = bm.ew36Pct[bm.ew36Pct.length - 1] ?? 0;
  document.getElementById('kpi-ew-cmp').textContent = `vs EW36: ${cumPct - lastEw >= 0 ? '+' : ''}${(cumPct - lastEw).toFixed(1)}%`;
  const alphaEl = document.getElementById('kpi-alpha');
  alphaEl.textContent = `${ts.excessReturnPct >= 0 ? '+' : ''}${ts.excessReturnPct.toFixed(2)}%`;
  alphaEl.className = `kpi-val ${ts.excessReturnPct >= 0 ? 'vn-up' : 'vn-down'}`;
  document.getElementById('kpi-maxdd').textContent = `Max DD: ${ts.maxDrawdownPct.toFixed(2)}% · Vol: ${ts.annVolPct.toFixed(1)}%`;

  document.getElementById('tab-pos-count').textContent = String(snap.positions.length);
  document.getElementById('tab-trade-count').textContent = String(state.trades.length);
  document.getElementById('tab-day-count').textContent = String(state.dailyLog.length);
  renderLiveClockPills();
}

function renderOverview() {
  const snap = getPortfolioSnapshot(state);
  const regime = analyzeMarketRegime(state);
  const bm = computeBenchmarksForLog(state);
  const ts = computeTearSheet(state.dailyLog, state.trades, state.config.initialCapital, state.config.cashYieldPct, state.totalCashYield);
  const stratMeta = getStrategyMeta(state.config.strategy);

  destroyChart('equity');
  charts.equity = renderEquityChart(
    document.getElementById('chart-equity'),
    document.getElementById('legend-equity'),
    state.dailyLog,
    bm
  );

  const pureEl = document.getElementById('ov-pure-badge');
  pureEl.textContent = `Pure CP: ${ts.pureStockReturnPct >= 0 ? '+' : ''}${ts.pureStockReturnPct.toFixed(2)}% · Lãi TM: +${ts.cashYieldContribPct.toFixed(2)}%`;
  pureEl.className = `badge ${ts.pureStockReturnPct >= 0 ? 'badge-up' : 'badge-down'} tabular-nums`;

  document.getElementById('ov-risk-sub').textContent = `Sizing: ${state.config.sizingMode} · Trần ngành: ${state.config.maxSectorPositions} mã (${state.config.maxSectorWeightPct}%) · VolTarget: ${state.config.volTargetEnabled ? state.config.volTargetPct + '%' : 'TẮT'} (VNI Vol20: ${regime.vnVol20}%)`;
  document.getElementById('ov-commentary').textContent = state.latestCommentary || 'Sẵn sàng giao dịch.';
  document.getElementById('ov-pending-count').textContent = state.pendingOrders?.length ? `${state.pendingOrders.length} lệnh chờ mở cửa phiên kế` : '';
  document.getElementById('ov-top-strat').textContent = stratMeta.name;

  // Allocation & Sector bars
  const allocRows = [
    { label: 'Tiền mặt (lãi ' + state.config.cashYieldPct + '%)', pct: snap.nav > 0 ? (snap.cash / snap.nav) * 100 : 100, color: 'var(--up)' }
  ];
  const secColors = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'];
  Object.entries(snap.sectorValues || {})
    .sort((a, b) => b[1] - a[1])
    .forEach(([sec, val], i) => {
      allocRows.push({ label: sec, pct: snap.nav > 0 ? (val / snap.nav) * 100 : 0, color: secColors[i % secColors.length] });
    });

  document.getElementById('ov-allocation').innerHTML = allocRows.map((r) => `
    <div>
      <div style="display:flex;justify-content:space-between;font-size:11px;">
        <span>${r.label}</span><strong class="tabular-nums">${r.pct.toFixed(1)}%</strong>
      </div>
      <div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, r.pct)}%;background:${r.color};"></div></div>
    </div>
  `).join('');

  // Recent 5 trades
  const rec = [...state.trades].reverse().slice(0, 5);
  document.getElementById('ov-recent-trades').innerHTML = rec.length
    ? rec.map((t) => `
      <div style="display:flex;justify-content:space-between;padding:5px 8px;border-radius:6px;background:var(--surface-alt);">
        <span><strong class="${t.side === 'BUY' ? 'vn-up' : 'vn-down'}">${t.side === 'BUY' ? 'MUA' : 'BÁN'}</strong> <strong>${t.sym}</strong> ${t.qty.toLocaleString('vi-VN')} @ ${formatPrice(t.price)}</span>
        <span class="muted tabular-nums">${t.dateStr}</span>
      </div>
    `).join('')
    : '<div class="muted">Chưa có lệnh nào khớp.</div>';

  // Top 8 signals
  const top8 = STOCK_UNIVERSE.map((m) => state.stocks[m.sym]).filter((s) => s?.ind).sort((a, b) => b.score - a.score).slice(0, 8);
  document.getElementById('tbody-ov-signals').innerHTML = top8.map((st) => {
    const L = st.ind.latest;
    const pCls = priceColorClass(L.price, L.ref, L.ceil, L.floor);
    return `
      <tr class="row-click" data-jump-sym="${st.meta.sym}">
        <td><strong>${st.meta.sym}</strong></td>
        <td class="muted">${st.meta.sector}</td>
        <td class="text-right tabular-nums ${pCls}"><strong>${formatPrice(L.price)}</strong></td>
        <td class="text-right tabular-nums ${pCls}">${L.chgPct >= 0 ? '+' : ''}${L.chgPct.toFixed(2)}%</td>
        <td class="text-right tabular-nums ${L.rs20 >= 0 ? 'vn-up' : 'vn-down'}">${L.rs20 >= 0 ? '+' : ''}${L.rs20.toFixed(1)}%</td>
        <td class="text-right tabular-nums ${L.volRatio >= 1.25 ? 'vn-up' : ''}">${L.volRatio.toFixed(2)}x</td>
        <td class="text-right tabular-nums muted">${L.vol20.toFixed(0)}%</td>
        <td class="text-right tabular-nums">${L.rsi.toFixed(1)}</td>
        <td class="text-right tabular-nums"><strong>${st.score}</strong></td>
        <td><span class="badge ${signalBadgeClass(st.signal)}">${st.signal}</span></td>
        <td class="muted" style="font-size:11px;">${st.reasons.slice(0, 2).join(', ') || '--'}</td>
      </tr>
    `;
  }).join('');
}

function renderTearSheet() {
  const ts = computeTearSheet(state.dailyLog, state.trades, state.config.initialCapital, state.config.cashYieldPct, state.totalCashYield);
  document.getElementById('ts-period-badge').textContent = state.dailyLog.length >= 2
    ? `${state.dailyLog[0].dateStr} → ${state.dailyLog[state.dailyLog.length - 1].dateStr} (${state.dailyLog.length - 1} phiên)`
    : 'Chưa đủ dữ liệu';

  const tiles = [
    { lbl: 'Tổng lợi nhuận', val: `${ts.totalReturnPct >= 0 ? '+' : ''}${ts.totalReturnPct.toFixed(2)}%`, sub: `VN-Index: ${ts.vnReturnPct >= 0 ? '+' : ''}${ts.vnReturnPct.toFixed(2)}%`, cls: ts.totalReturnPct >= 0 ? 'vn-up' : 'vn-down' },
    { lbl: 'Pure Alpha (CP)', val: `${ts.pureStockReturnPct >= 0 ? '+' : ''}${ts.pureStockReturnPct.toFixed(2)}%`, sub: `Lãi tiền mặt: +${ts.cashYieldContribPct.toFixed(2)}%`, cls: ts.pureStockReturnPct >= 0 ? 'vn-up' : 'vn-down' },
    { lbl: 'CAGR (Năm hóa)', val: `${ts.cagrPct >= 0 ? '+' : ''}${ts.cagrPct.toFixed(2)}%`, sub: `VNI CAGR: ${ts.vnCagrPct >= 0 ? '+' : ''}${ts.vnCagrPct.toFixed(2)}%`, cls: ts.cagrPct >= 0 ? 'vn-up' : 'vn-down' },
    { lbl: 'Sharpe / Rf', val: `${ts.sharpe.toFixed(2)}`, sub: `Excess Rf: ${ts.sharpeExcessRf.toFixed(2)}`, cls: ts.sharpe >= 1 ? 'vn-up' : ts.sharpe < 0 ? 'vn-down' : '' },
    { lbl: 'Sortino Ratio', val: `${ts.sortino.toFixed(2)}`, sub: `Downside: ${ts.downsideDevPct.toFixed(1)}%`, cls: ts.sortino >= 1.2 ? 'vn-up' : ts.sortino < 0 ? 'vn-down' : '' },
    { lbl: 'Calmar Ratio', val: `${ts.calmar.toFixed(2)}`, sub: `Recovery: ${ts.recoveryFactor.toFixed(2)}x`, cls: ts.calmar >= 0.8 ? 'vn-up' : '' },
    { lbl: 'Ann. Volatility', val: `${ts.annVolPct.toFixed(2)}%`, sub: `Exposure TB: ${ts.avgExposurePct}%`, cls: '' },
    { lbl: 'Ulcer Index', val: `${ts.ulcerIndex.toFixed(2)}`, sub: `Martin Ratio: ${ts.martinRatio.toFixed(2)}`, cls: '' },
    { lbl: 'Beta / R²', val: `${ts.beta.toFixed(2)}`, sub: `R²: ${ts.rSquared.toFixed(1)}% · Corr: ${ts.correlation.toFixed(2)}`, cls: '' },
    { lbl: 'Jensen Alpha', val: `${ts.jensenAlphaPct >= 0 ? '+' : ''}${ts.jensenAlphaPct.toFixed(2)}%`, sub: `Info Ratio: ${ts.informationRatio.toFixed(2)}`, cls: ts.jensenAlphaPct >= 0 ? 'vn-up' : 'vn-down' },
    { lbl: 'Up / Down Capture', val: `${ts.upCapturePct.toFixed(0)}% / ${ts.downCapturePct.toFixed(0)}%`, sub: 'Tốt khi Up > Down', cls: ts.upCapturePct > ts.downCapturePct ? 'vn-up' : '' },
    { lbl: 'VaR / CVaR (95%)', val: `${ts.var95Pct.toFixed(2)}%`, sub: `CVaR: ${ts.cvar95Pct.toFixed(2)}% · Tail: ${ts.tailRatio.toFixed(2)}`, cls: 'vn-down' }
  ];
  document.getElementById('ts-metrics-grid').innerHTML = tiles.map((t) => `
    <div class="metric-tile">
      <div class="m-lbl">${t.lbl}</div>
      <div class="m-val ${t.cls}">${t.val}</div>
      <div class="m-sub">${t.sub}</div>
    </div>
  `).join('');

  document.getElementById('ts-dd-sub').textContent = `Max DD: ${ts.maxDrawdownPct.toFixed(2)}% · Dài nhất: ${ts.maxDdDuration}p`;
  destroyChart('underwater');
  charts.underwater = renderUnderwaterChart(document.getElementById('chart-underwater'), ts.underwater);
  destroyChart('rolling');
  charts.rolling = renderRollingChart(document.getElementById('chart-rolling'), ts.rolling);

  // Monthly Heatmap
  if (!ts.monthlyHeatmap.length) {
    document.getElementById('ts-monthly-wrap').innerHTML = '<div class="muted" style="padding:18px;text-align:center;">Chưa đủ dữ liệu tháng để lập Heatmap.</div>';
  } else {
    const hdr = ['Năm', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12', 'YTD', 'VNI'];
    const rows = ts.monthlyHeatmap.map((y) => {
      const cells = [];
      for (let m = 1; m <= 12; m++) {
        const v = y.months[m];
        cells.push(v !== undefined
          ? `<td class="hm-cell" style="background:${heatColor(v, 7)};">${v >= 0 ? '+' : ''}${v.toFixed(1)}</td>`
          : '<td class="muted">--</td>');
      }
      return `<tr><td><strong>${y.year}</strong></td>${cells.join('')}<td style="background:${heatColor(y.ytd, 20)};font-weight:700;">${y.ytd >= 0 ? '+' : ''}${y.ytd.toFixed(1)}%</td><td class="muted">${y.vnYtd >= 0 ? '+' : ''}${y.vnYtd.toFixed(1)}%</td></tr>`;
    }).join('');
    document.getElementById('ts-monthly-wrap').innerHTML = `<table class="hm-table"><thead><tr>${hdr.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
  }

  // IS / OOS table
  if (ts.isOos?.inSample && ts.isOos?.outOfSample) {
    const mkRow = (lbl, seg) => `
      <tr>
        <td><strong>${lbl}</strong><div class="muted" style="font-size:10px;">${seg.label}</div></td>
        <td class="text-right tabular-nums ${seg.retPct >= 0 ? 'vn-up' : 'vn-down'}"><strong>${seg.retPct >= 0 ? '+' : ''}${seg.retPct.toFixed(2)}%</strong></td>
        <td class="text-right tabular-nums muted">${seg.vnPct >= 0 ? '+' : ''}${seg.vnPct.toFixed(2)}%</td>
        <td class="text-right tabular-nums"><strong>${seg.sharpe.toFixed(2)}</strong></td>
        <td class="text-right tabular-nums vn-down">${seg.maxDdPct.toFixed(2)}%</td>
        <td class="text-right tabular-nums">${seg.trades} (${seg.winRate}%)</td>
      </tr>
    `;
    document.getElementById('ts-isoos-wrap').innerHTML = `
      <table><thead><tr><th>Phân đoạn</th><th class="text-right">Bot %</th><th class="text-right">VNI %</th><th class="text-right">Sharpe</th><th class="text-right">Max DD</th><th class="text-right">Lệnh (WR)</th></tr></thead>
      <tbody>${mkRow('In-Sample (60%)', ts.isOos.inSample)}${mkRow('Out-of-Sample (40%)', ts.isOos.outOfSample)}</tbody></table>
    `;
  } else {
    document.getElementById('ts-isoos-wrap').innerHTML = '<div class="muted" style="padding:12px;">Cần tối thiểu 40 phiên để tách IS/OOS.</div>';
  }

  // Trade Diagnostics
  document.getElementById('ts-trade-stats').innerHTML = [
    { lbl: 'Win Rate (RT)', val: `${ts.winRatePct.toFixed(1)}%`, sub: `${ts.roundTrips.length} round-trip` },
    { lbl: 'Profit Factor', val: `${ts.profitFactor.toFixed(2)}`, sub: `Payoff: ${ts.payoffRatio.toFixed(2)}` },
    { lbl: 'Expectancy / Lệnh', val: `${ts.expectancyPct >= 0 ? '+' : ''}${ts.expectancyPct.toFixed(2)}%`, sub: `${formatShortVND(ts.expectancyVnd)}` },
    { lbl: 'Avg Hold / Turnover', val: `${ts.avgHoldDays.toFixed(1)}p`, sub: `${ts.turnoverRatio.toFixed(1)}x/năm · Kelly ${(ts.kellyPct / 2).toFixed(1)}%` },
    { lbl: 'TB Thắng / Thua', val: `+${ts.avgWinPct.toFixed(1)}%`, sub: `${ts.avgLossPct.toFixed(1)}%` },
    { lbl: 'Chuỗi Thắng / Thua', val: `${ts.maxWinStreak} / ${ts.maxLossStreak}`, sub: 'Liên tiếp tối đa' },
    { lbl: 'Omega Ratio', val: `${ts.omega.toFixed(2)}`, sub: `Skew: ${ts.skewness}` },
    { lbl: 'Ngày Tốt / Xấu nhất', val: `+${ts.bestDayPct.toFixed(2)}%`, sub: `${ts.worstDayPct.toFixed(2)}%` }
  ].map((t) => `<div class="metric-tile"><div class="m-lbl">${t.lbl}</div><div class="m-val">${t.val}</div><div class="m-sub">${t.sub}</div></div>`).join('');

  // Monte Carlo
  if (ts.monteCarlo) {
    const mc = ts.monteCarlo;
    document.getElementById('ts-mc-badge').textContent = `${mc.sims} paths · ${mc.horizonDays}p tới`;
    const maxCnt = Math.max(1, ...mc.histogram.map((b) => b.count));
    const barsHtml = mc.histogram.map((b) => {
      const h = Math.max(4, Math.round((b.count / maxCnt) * 100));
      const bg = b.lo >= 0 ? 'var(--up)' : b.hi <= 0 ? 'var(--down)' : 'var(--ref)';
      return `<div class="mc-bar" style="height:${h}%;background:${bg};opacity:0.85;" title="${b.lo}% → ${b.hi}%: ${b.count} kịch bản"></div>`;
    }).join('');
    document.getElementById('ts-mc-wrap').innerHTML = `
      <div class="mc-bars">${barsHtml}</div>
      <div style="display:flex;justify-content:space-between;font-size:10px;margin-top:4px;" class="muted tabular-nums">
        <span>P5: ${mc.p5 >= 0 ? '+' : ''}${mc.p5}%</span>
        <span>P25: ${mc.p25 >= 0 ? '+' : ''}${mc.p25}%</span>
        <strong>P50: ${mc.p50 >= 0 ? '+' : ''}${mc.p50}%</strong>
        <span>P75: ${mc.p75 >= 0 ? '+' : ''}${mc.p75}%</span>
        <span>P95: ${mc.p95 >= 0 ? '+' : ''}${mc.p95}%</span>
      </div>
      <div class="metric-grid" style="margin-top:10px;">
        <div class="metric-tile"><div class="m-lbl">Xác suất có lãi</div><div class="m-val vn-up">${mc.probProfit}%</div></div>
        <div class="metric-tile"><div class="m-lbl">XS DD ≤ -10%</div><div class="m-val vn-ref">${mc.probDd10}%</div></div>
        <div class="metric-tile"><div class="m-lbl">XS DD ≤ -15%</div><div class="m-val vn-down">${mc.probDd15}%</div></div>
        <div class="metric-tile"><div class="m-lbl">DD xấu nhất (P5)</div><div class="m-val vn-down">${mc.worstDdP5}%</div></div>
      </div>
    `;
  } else {
    document.getElementById('ts-mc-badge').textContent = 'Cần ≥ 20 phiên';
    document.getElementById('ts-mc-wrap').innerHTML = '<div class="muted" style="padding:18px;text-align:center;">Chạy Backtest ≥ 20 phiên để xem phân phối Monte Carlo.</div>';
  }

  // Exit Breakdown & Attribution
  document.getElementById('ts-exit-wrap').innerHTML = ts.exitBreakdown.length
    ? `<table><thead><tr><th>Lý do thoát</th><th class="text-right">SL</th><th class="text-right">WR</th><th class="text-right">TB %</th><th class="text-right">Tổng P&amp;L</th></tr></thead><tbody>${ts.exitBreakdown.map((e) => `
      <tr><td><strong>${e.category}</strong></td><td class="text-right tabular-nums">${e.count}</td><td class="text-right tabular-nums">${e.winRate.toFixed(0)}%</td><td class="text-right tabular-nums ${e.avgPct >= 0 ? 'vn-up' : 'vn-down'}">${e.avgPct >= 0 ? '+' : ''}${e.avgPct.toFixed(2)}%</td><td class="text-right tabular-nums ${e.totalPnL >= 0 ? 'vn-up' : 'vn-down'}"><strong>${formatShortVND(e.totalPnL)}</strong></td></tr>
    `).join('')}</tbody></table>`
    : '<div class="muted" style="padding:12px;">Chưa có lệnh bán nào để thống kê.</div>';

  if (ts.tickerAttribution.length) {
    const top3 = ts.tickerAttribution.slice(0, 3);
    const bot3 = [...ts.tickerAttribution].reverse().slice(0, 3).filter((x) => x.totalPnL < 0);
    document.getElementById('ts-attrib-wrap').innerHTML = `
      <div class="info-box" style="display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;">
        <div><strong class="vn-up">Top đóng góp lãi:</strong> ${top3.map((x) => `${x.sym} (${x.totalPnL >= 0 ? '+' : ''}${formatShortVND(x.totalPnL)})`).join(' · ')}</div>
        ${bot3.length ? `<div><strong class="vn-down">Kéo giảm nhiều nhất:</strong> ${bot3.map((x) => `${x.sym} (${formatShortVND(x.totalPnL)})`).join(' · ')}</div>` : ''}
      </div>
    `;
  } else {
    document.getElementById('ts-attrib-wrap').innerHTML = '';
  }
}

async function runLabComparison() {
  const btn = document.getElementById('btn-run-compare');
  btn.disabled = true;
  btn.textContent = 'Đang chạy 8 chiến lược...';
  try {
    const days = parseInt(document.getElementById('sel-lab-horizon').value, 10) || 480;
    const ds = await fetchRealHistory(days);
    readConfigInputs();
    const runs = runStrategyComparison(ds, {
      ...state.config,
      execMode: state.config.execMode,
      slippageBps: state.config.slippageBps
    });
    lastCompareRuns = runs;
    lastCompareVnLog = runs[0]?.dailyLog || [];
    renderLabComparison();
  } catch (err) {
    console.error('Compare error:', err);
  } finally {
    btn.disabled = false;
    btn.textContent = '⚡ Chạy So Sánh 8 Chiến Lược';
  }
}

function renderLabComparison() {
  if (!lastCompareRuns) return;
  destroyChart('compare');
  charts.compare = renderStrategyCompareChart(
    document.getElementById('chart-compare'),
    document.getElementById('legend-compare'),
    lastCompareRuns,
    lastCompareVnLog
  );

  const enriched = lastCompareRuns.map((r) => ({
    ...r,
    ts: computeTearSheet(r.dailyLog, r.trades, r.initialCapital, r.cashYieldPct, r.totalCashYield)
  })).sort((a, b) => b.ts.sharpe - a.ts.sharpe);

  document.getElementById('tbody-lab-compare').innerHTML = enriched.map((r) => {
    const t = r.ts;
    const badge = r.id === state.config.strategy ? ' <span class="tag-pro">ĐANG DÙNG</span>' : '';
    return `
      <tr>
        <td><strong>${r.name}</strong>${badge}</td>
        <td class="text-right tabular-nums ${t.totalReturnPct >= 0 ? 'vn-up' : 'vn-down'}"><strong>${t.totalReturnPct >= 0 ? '+' : ''}${t.totalReturnPct.toFixed(2)}%</strong></td>
        <td class="text-right tabular-nums ${t.pureStockReturnPct >= 0 ? 'vn-up' : 'vn-down'}">${t.pureStockReturnPct >= 0 ? '+' : ''}${t.pureStockReturnPct.toFixed(2)}%</td>
        <td class="text-right tabular-nums vn-down">${t.maxDrawdownPct.toFixed(2)}%</td>
        <td class="text-right tabular-nums"><strong>${t.sharpe.toFixed(2)}</strong></td>
        <td class="text-right tabular-nums">${t.sortino.toFixed(2)}</td>
        <td class="text-right tabular-nums">${t.calmar.toFixed(2)}</td>
        <td class="text-right tabular-nums">${t.winRatePct.toFixed(1)}%</td>
        <td class="text-right tabular-nums">${t.profitFactor.toFixed(2)}</td>
        <td class="text-right tabular-nums">${t.roundTrips.length}</td>
        <td class="text-right tabular-nums">${t.avgExposurePct}%</td>
        <td class="text-right tabular-nums">${t.isOos ? `${t.isOos.inSample.sharpe} / ${t.isOos.outOfSample.sharpe}` : '--'}</td>
      </tr>
    `;
  }).join('');
}

async function runLabFactors() {
  const btn = document.getElementById('btn-run-factors');
  btn.disabled = true;
  btn.textContent = 'Đang tính IC/IR...';
  try {
    const days = parseInt(document.getElementById('sel-lab-horizon').value, 10) || 480;
    const fwd = parseInt(document.getElementById('sel-factor-fwd').value, 10) || 10;
    const ds = await fetchRealHistory(days);
    lastFactorLab = computeFactorLab(ds, fwd);
    renderLabFactors();
  } finally {
    btn.disabled = false;
    btn.textContent = '🧪 Tính IC / IR';
  }
}

function renderLabFactors() {
  if (!lastFactorLab || !lastFactorLab.ready) return;
  document.getElementById('factor-lab-meta').textContent =
    `Mẫu dữ liệu thật: ${lastFactorLab.dateRange} · ${lastFactorLab.observations} kỳ lấy mẫu · Forward ${lastFactorLab.forwardDays} phiên · 36 mã HOSE`;
  document.getElementById('tbody-factor-lab').innerHTML = lastFactorLab.factors.map((f) => {
    const icCls = f.icMean >= 2 ? 'vn-up' : f.icMean <= -2 ? 'vn-down' : '';
    const qHtml = f.quantiles.map((q, idx) => `
      <div class="q-cell" style="background:${heatColor(q, 2.5)};" title="Nhóm Q${idx + 1}: ${q >= 0 ? '+' : ''}${q}%">${q >= 0 ? '+' : ''}${q}%</div>
    `).join('');
    return `
      <tr>
        <td><strong>${f.name}</strong><div class="muted" style="font-size:10px;">${f.hint}</div></td>
        <td class="text-right tabular-nums ${icCls}"><strong>${f.icMean >= 0 ? '+' : ''}${f.icMean.toFixed(2)}%</strong></td>
        <td class="text-right tabular-nums muted">${f.icStd.toFixed(2)}%</td>
        <td class="text-right tabular-nums ${f.icIr >= 0.15 ? 'vn-up' : f.icIr <= -0.15 ? 'vn-down' : ''}"><strong>${f.icIr >= 0 ? '+' : ''}${f.icIr.toFixed(2)}</strong></td>
        <td class="text-right tabular-nums">${f.winIcPct.toFixed(1)}%</td>
        <td class="text-right tabular-nums ${f.spreadQ5Q1 >= 0 ? 'vn-up' : 'vn-down'}"><strong>${f.spreadQ5Q1 >= 0 ? '+' : ''}${f.spreadQ5Q1.toFixed(2)}%</strong></td>
        <td><div class="q-bars">${qHtml}</div></td>
      </tr>
    `;
  }).join('');
}

function renderHeatmapAndRisk() {
  const sectors = computeSectorHeatmap(state);
  document.getElementById('sector-treemap').innerHTML = sectors.map((sec) => `
    <div class="sec-tile" style="background:${heatColor(sec.weightedChg, 5)};">
      <div style="display:flex;justify-content:space-between;align-items:baseline;">
        <strong style="font-size:13px;">${sec.sector}</strong>
        <span class="tabular-nums ${sec.weightedChg >= 0 ? 'vn-up' : 'vn-down'}" style="font-weight:700;">${sec.weightedChg >= 0 ? '+' : ''}${sec.weightedChg.toFixed(2)}%</span>
      </div>
      <div class="muted tabular-nums" style="font-size:11px;white-space:nowrap;">
        20p: <strong class="${sec.avgRet20 >= 0 ? 'vn-up' : 'vn-down'}">${sec.avgRet20 >= 0 ? '+' : ''}${sec.avgRet20.toFixed(1)}%</strong> · &gt;MA20: ${sec.breadthPct}% · GTGD: ${sec.totalTurnover.toFixed(0)}&nbsp;tỷ
      </div>
      <div class="sec-chips">
        ${sec.stocks.map((st) => `
          <span class="sec-chip" data-jump-sym="${st.sym}" style="background:${heatColor(st.chgPct, 6)};color:var(--fg);">
            ${st.sym} ${st.chgPct >= 0 ? '+' : ''}${st.chgPct.toFixed(1)}%
          </span>
        `).join('')}
      </div>
    </div>
  `).join('');

  // Correlation matrix (held positions, or top 8 scores if flat)
  const snap = getPortfolioSnapshot(state);
  const corrSyms = snap.positions.length >= 2
    ? snap.positions.map((p) => p.sym)
    : STOCK_UNIVERSE.map((m) => state.stocks[m.sym]).filter((s) => s?.ind).sort((a, b) => b.score - a.score).slice(0, 8).map((s) => s.meta.sym);

  const cm = computeCorrelationMatrix(state, corrSyms, 60);
  const badge = document.getElementById('corr-avg-badge');
  badge.textContent = `Corr TB: ${cm.avgPairwise.toFixed(2)}`;
  badge.className = `badge ${cm.avgPairwise > 0.65 ? 'badge-down' : cm.avgPairwise < 0.45 ? 'badge-up' : ''} tabular-nums`;

  if (cm.syms.length >= 2) {
    const thead = `<tr><th></th>${cm.syms.map((s) => `<th>${s}</th>`).join('')}</tr>`;
    const tbody = cm.matrix.map((row, i) => `
      <tr>
        <td><strong>${cm.syms[i]}</strong></td>
        ${row.map((v, j) => `<td style="background:${i === j ? 'var(--surface-alt)' : corrColor(v)};">${v.toFixed(2)}</td>`).join('')}
      </tr>
    `).join('');
    document.getElementById('corr-matrix-wrap').innerHTML = `<table class="corr-table"><thead>${thead}</thead><tbody>${tbody}</tbody></table>`;
  }

  // Sector Exposure vs Cap
  const cap = Number(state.config.maxSectorWeightPct || 40);
  document.getElementById('sec-cap-badge').textContent = `Trần: ${cap}% / ${state.config.maxSectorPositions} mã`;
  const expEntries = Object.entries(snap.sectorValues || {}).sort((a, b) => b[1] - a[1]);
  document.getElementById('sector-exposure-bars').innerHTML = expEntries.length
    ? expEntries.map(([sec, val]) => {
      const pct = snap.nav > 0 ? (val / snap.nav) * 100 : 0;
      const cnt = snap.sectorCounts[sec] || 0;
      const over = pct > cap || cnt > state.config.maxSectorPositions;
      return `
        <div>
          <div style="display:flex;justify-content:space-between;font-size:12px;">
            <span><strong>${sec}</strong> (${cnt}/${state.config.maxSectorPositions} mã)</span>
            <span class="tabular-nums ${over ? 'vn-down' : ''}"><strong>${pct.toFixed(1)}%</strong> / ${cap}%</span>
          </div>
          <div class="progress-track" style="height:8px;"><div class="progress-fill" style="width:${Math.min(100, (pct / cap) * 100)}%;background:${over ? 'var(--down)' : 'var(--primary)'};"></div></div>
        </div>
      `;
    }).join('')
    : '<div class="muted" style="padding:16px;text-align:center;">Đang giữ 100% tiền mặt — rủi ro tập trung ngành = 0%.</div>';
}

function renderMarket() {
  const st = state.stocks[selectedSym];
  if (!st || !st.ind) return;
  const L = st.ind.latest;
  const symSel = document.getElementById('sel-chart-sym');
  if (!symSel.options.length) {
    symSel.innerHTML = STOCK_UNIVERSE.map((m) => `<option value="${m.sym}">${m.sym} — ${m.sector}</option>`).join('');
  }
  symSel.value = selectedSym;
  document.getElementById('stk-chart-title').textContent = `Biểu Đồ TradingView · ${selectedSym} (${st.meta.name})`;
  document.getElementById('stk-chart-sub').textContent = `${st.meta.sector} · Điểm Quant: ${st.score}/100 (${st.signal}) · RS20: ${L.rs20 >= 0 ? '+' : ''}${L.rs20.toFixed(1)}% · Vol20: ${L.vol20.toFixed(0)}%/năm`;

  const symTrades = state.trades.filter((t) => t.sym === selectedSym);
  destroyChart('stock');
  charts.stock = renderStockChart(
    document.getElementById('chart-stock'),
    document.getElementById('chart-stock-sub'),
    document.getElementById('legend-stock'),
    document.getElementById('legend-stock-sub'),
    st.bars,
    st.ind,
    symTrades,
    subChartMode
  );

  const pCls = priceColorClass(L.price, L.ref, L.ceil, L.floor);
  document.getElementById('stk-stats-box').innerHTML = `
    <div style="display:flex;justify-content:space-between;"><span class="${pCls}" style="font-size:17px;font-weight:700;">${formatPrice(L.price)}</span><span class="${pCls}">${L.chgPct >= 0 ? '+' : ''}${L.chgPct.toFixed(2)}%</span></div>
    <div class="muted" style="font-size:11px;margin-top:4px;">TC: <span class="vn-ref">${formatPrice(L.ref)}</span> · Trần: <span class="vn-ceil">${formatPrice(L.ceil)}</span> · Sàn: <span class="vn-floor">${formatPrice(L.floor)}</span></div>
    <div style="font-size:11px;margin-top:4px;">ATR(14): <strong>${formatPrice(L.atr)}</strong> (${L.atrPct.toFixed(1)}%) · RSI: <strong>${L.rsi.toFixed(1)}</strong> · Vol: <strong>${L.volRatio.toFixed(2)}x</strong></div>
  `;
  document.getElementById('stk-reasons-box').innerHTML = `<strong>Lý do chấm điểm (${st.score}/100):</strong><br>${st.reasons.length ? st.reasons.map((r) => '• ' + r).join('<br>') : 'Không có tín hiệu nổi bật.'}`;
  renderOrderEstimate();

  // Scanner table
  const q = (document.getElementById('inp-mkt-search').value || '').trim().toUpperCase();
  const sec = document.getElementById('sel-sector-filter').value;
  const rows = STOCK_UNIVERSE.filter((m) => {
    if (sec !== 'ALL' && m.sector !== sec) return false;
    if (q && !m.sym.includes(q) && !m.name.toUpperCase().includes(q)) return false;
    return true;
  }).map((m) => state.stocks[m.sym]).filter((s) => s?.ind).sort((a, b) => b.score - a.score);

  document.getElementById('tbody-scanner').innerHTML = rows.map((s) => {
    const x = s.ind.latest;
    const c = priceColorClass(x.price, x.ref, x.ceil, x.floor);
    return `
      <tr class="row-click ${s.meta.sym === selectedSym ? 'row-selected' : ''}" data-sym="${s.meta.sym}">
        <td><strong>${s.meta.sym}</strong></td>
        <td class="muted">${s.meta.sector}</td>
        <td class="text-right tabular-nums vn-ref">${formatPrice(x.ref)}</td>
        <td class="text-right tabular-nums ${c}"><strong>${formatPrice(x.price)}</strong></td>
        <td class="text-right tabular-nums ${c}">${x.chgPct >= 0 ? '+' : ''}${x.chgPct.toFixed(2)}%</td>
        <td class="text-right tabular-nums ${x.rs20 >= 0 ? 'vn-up' : 'vn-down'}">${x.rs20 >= 0 ? '+' : ''}${x.rs20.toFixed(1)}%</td>
        <td class="text-right tabular-nums ${x.volRatio >= 1.25 ? 'vn-up' : ''}">${x.volRatio.toFixed(2)}x</td>
        <td class="text-right tabular-nums muted">${x.vol20.toFixed(0)}%</td>
        <td class="text-right tabular-nums">${x.rsi.toFixed(1)}</td>
        <td class="text-right tabular-nums ${x.macdHist >= 0 ? 'vn-up' : 'vn-down'}">${x.macdHist.toFixed(0)}</td>
        <td class="text-right tabular-nums"><strong>${s.score}</strong></td>
        <td><span class="badge ${signalBadgeClass(s.signal)}">${s.signal}</span></td>
      </tr>
    `;
  }).join('');
}

function renderOrderEstimate() {
  const st = state.stocks[selectedSym];
  if (!st?.ind) return;
  const qty = Math.floor((parseInt(document.getElementById('inp-order-qty').value, 10) || 0) / 100) * 100;
  const px = st.ind.latest.price;
  const gross = qty * px;
  const fee = Math.round(gross * state.config.feeRate);
  const tax = manualSide === 'SELL' ? Math.round(gross * SELL_TAX_RATE) : 0;
  const h = getHoldingSummary(state, selectedSym);
  const extra = manualSide === 'BUY'
    ? `Sức mua: ${formatShortVND(state.cash)}`
    : `Khả dụng: ${h ? h.availQty.toLocaleString('vi-VN') : 0} cp`;
  document.getElementById('order-est').textContent = `GT: ${formatVND(gross)} · Phí/thuế: ${formatVND(fee + tax)} · ${extra}`;
}

function renderPortfolio() {
  const snap = getPortfolioSnapshot(state);
  document.getElementById('pos-summary-badge').textContent = `${snap.positions.length} vị thế · CP ${snap.exposurePct.toFixed(1)}%`;
  const tbody = document.getElementById('tbody-holdings');
  if (!snap.positions.length) {
    tbody.innerHTML = '<tr><td colspan="10" class="muted" style="text-align:center;padding:22px;">Chưa nắm giữ cổ phiếu nào — đang giữ 100% tiền mặt.</td></tr>';
    return;
  }
  tbody.innerHTML = snap.positions.map((p) => {
    const wt = snap.nav > 0 ? (p.mktVal / snap.nav) * 100 : 0;
    const pCls = p.pnl >= 0 ? 'vn-up' : 'vn-down';
    return `
      <tr>
        <td><strong>${p.sym}</strong> <span class="muted" style="font-size:10px;">${p.entryTag}</span></td>
        <td class="muted">${p.sector}</td>
        <td class="text-right tabular-nums">${p.totalQty.toLocaleString('vi-VN')}</td>
        <td class="text-right tabular-nums">${p.availQty.toLocaleString('vi-VN')} / <span class="muted">${p.pendingQty.toLocaleString('vi-VN')}</span></td>
        <td class="text-right tabular-nums">${formatPrice(p.avgCost)}</td>
        <td class="text-right tabular-nums"><strong>${formatPrice(p.price)}</strong></td>
        <td class="text-right tabular-nums">${formatShortVND(p.mktVal)} (${wt.toFixed(1)}%)</td>
        <td class="text-right tabular-nums ${pCls}"><strong>${p.pnl >= 0 ? '+' : ''}${formatShortVND(p.pnl)} (${p.pnlPct >= 0 ? '+' : ''}${p.pnlPct.toFixed(2)}%)</strong></td>
        <td class="text-right tabular-nums muted">${formatPrice(p.stopPrice)} / ${formatPrice(p.peakPrice)}</td>
        <td class="text-right"><button class="btn btn-quick-sell" data-sym="${p.sym}" ${p.availQty < 100 ? 'disabled' : ''}>Bán hết</button></td>
      </tr>
    `;
  }).join('');
}

function renderTradesAndDaily() {
  const sideF = document.getElementById('sel-trade-side').value;
  const symF = (document.getElementById('inp-trade-sym').value || '').trim().toUpperCase();
  const list = [...state.trades].reverse().filter((t) => {
    if (sideF !== 'ALL' && t.side !== sideF) return false;
    if (symF && !t.sym.includes(symF)) return false;
    return true;
  });
  const totalFeeTax = state.trades.reduce((a, t) => a + (t.fee || 0) + (t.tax || 0), 0);
  const netRealized = state.trades.filter((t) => t.side === 'SELL').reduce((a, t) => a + (t.realizedPnL || 0), 0);
  document.getElementById('trade-summary-strip').textContent =
    `${state.trades.length} lệnh · Lãi chốt: ${netRealized >= 0 ? '+' : ''}${formatVND(netRealized)} · Lãi TM: ${formatVND(state.totalCashYield || 0)} · Phí/thuế: ${formatVND(totalFeeTax)}`;

  document.getElementById('tbody-trades').innerHTML = list.length
    ? list.slice(0, 250).map((t) => `
      <tr>
        <td class="muted tabular-nums">#${t.seqId}</td>
        <td class="tabular-nums">${t.dateStr}</td>
        <td><strong>${t.sym}</strong></td>
        <td><span class="badge ${t.side === 'BUY' ? 'badge-up' : 'badge-down'}">${t.side === 'BUY' ? 'MUA' : 'BÁN'}</span></td>
        <td><span class="badge muted">${t.source}</span></td>
        <td class="text-right tabular-nums">${t.qty.toLocaleString('vi-VN')}</td>
        <td class="text-right tabular-nums">${formatPrice(t.price)}</td>
        <td class="text-right tabular-nums">${formatShortVND(t.gross)}</td>
        <td class="text-right tabular-nums muted">${formatVND((t.fee || 0) + (t.tax || 0))}</td>
        <td class="text-right tabular-nums">${t.side === 'SELL' && t.realizedPnL !== null ? `<span class="${t.realizedPnL >= 0 ? 'vn-up' : 'vn-down'}"><strong>${t.realizedPnL >= 0 ? '+' : ''}${formatShortVND(t.realizedPnL)}</strong> (${t.realizedPct >= 0 ? '+' : ''}${Number(t.realizedPct).toFixed(1)}%)</span>` : '<span class="muted">--</span>'}</td>
        <td style="font-size:11px;">${t.reason}</td>
      </tr>
    `).join('')
    : '<tr><td colspan="11" class="muted" style="text-align:center;padding:18px;">Chưa có lệnh khớp nào.</td></tr>';

  destroyChart('dailyPnl');
  charts.dailyPnl = renderDailyPnlChart(document.getElementById('chart-daily-pnl'), state.dailyLog);

  document.getElementById('tbody-daily').innerHTML = [...state.dailyLog].reverse().slice(0, 250).map((d) => `
    <tr>
      <td class="tabular-nums muted">#${d.day}</td>
      <td class="tabular-nums">${d.dateStr}</td>
      <td class="text-right tabular-nums">${d.vnIndex.toFixed(2)}</td>
      <td class="text-right tabular-nums"><strong>${formatShortVND(d.nav)}</strong></td>
      <td class="text-right tabular-nums ${d.dailyPnL >= 0 ? 'vn-up' : 'vn-down'}">${d.dailyPnL >= 0 ? '+' : ''}${formatShortVND(d.dailyPnL)}</td>
      <td class="text-right tabular-nums ${d.cumPct >= 0 ? 'vn-up' : 'vn-down'}"><strong>${d.cumPct >= 0 ? '+' : ''}${d.cumPct.toFixed(2)}%</strong></td>
      <td class="text-right tabular-nums vn-down">${d.drawdownPct.toFixed(2)}%</td>
      <td class="text-right tabular-nums">${d.exposurePct.toFixed(1)}%</td>
      <td class="text-right tabular-nums">${d.tradesCount}</td>
    </tr>
  `).join('');
}

function renderActiveTab() {
  renderHeaderAndKpis();
  if (activeTab === 'overview') renderOverview();
  else if (activeTab === 'tearsheet') renderTearSheet();
  else if (activeTab === 'lab') {
    if (lastCompareRuns) renderLabComparison();
    if (lastFactorLab) renderLabFactors();
  } else if (activeTab === 'heatmap') renderHeatmapAndRisk();
  else if (activeTab === 'market') renderMarket();
  else if (activeTab === 'portfolio') renderPortfolio();
  else if (activeTab === 'trades') renderTradesAndDaily();
}

function switchTab(tab) {
  activeTab = tab;
  document.querySelectorAll('.tab-btn').forEach((b) => b.setAttribute('data-active', b.dataset.tab === tab ? 'true' : 'false'));
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('hidden', p.id !== `panel-${tab}`));
  renderActiveTab();
  if (tab === 'lab' && !lastCompareRuns) runLabComparison();
  if (tab === 'lab' && !lastFactorLab) runLabFactors();
}

function downloadCSV(filename, headers, rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = '\uFEFF' + [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

// =========================================================================
// SCENARIO & BACKTEST ACTIONS
// =========================================================================
function stopAutoPlay() {
  if (playTimer) {
    clearInterval(playTimer);
    playTimer = null;
  }
  const btn = document.getElementById('btn-play');
  if (btn) btn.textContent = '▶ Tự động';
}

async function initScenario(scenario, autoRunAll = false) {
  stopAutoPlay();
  state.config.scenario = isValidScenario(scenario) ? scenario : 'live_daily';
  document.getElementById('sel-scenario').value = state.config.scenario;
  const days = getHistoryFetchDays(state.config.scenario);
  const ds = await fetchRealHistory(days);
  if (isLiveDailyMode(state.config.scenario)) {
    initLiveDailyAccount(state, ds);
    await fetchLiveOverlayOnce();
  } else {
    initRealBacktest(state, ds);
    if (autoRunAll) {
      let res;
      do { res = stepOneBacktestDay(state); } while (res.ok && !res.eof);
    }
  }
  renderActiveTab();
  await persistFullReset();
}

async function stepDays(n) {
  const newTrades = [];
  const newLogs = [];
  for (let i = 0; i < n; i++) {
    const res = stepOneBacktestDay(state);
    if (!res.ok || res.eof) {
      stopAutoPlay();
      break;
    }
    newTrades.push(...res.newTrades);
    if (res.newDailyLog) newLogs.push(res.newDailyLog);
  }
  renderActiveTab();
  if (newLogs.length) await persistIncremental(newTrades, newLogs);
}

// =========================================================================
// EVENTS & BOOT
// =========================================================================
function bindEvents() {
  if (localStorage.getItem('vnquant_theme') === 'light') document.documentElement.classList.add('light');
  document.getElementById('btn-theme').addEventListener('click', () => {
    document.documentElement.classList.toggle('light');
    localStorage.setItem('vnquant_theme', document.documentElement.classList.contains('light') ? 'light' : 'dark');
    renderActiveTab();
  });

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Jump to stock chart from Overview signals or Heatmap chips
  document.getElementById('app').addEventListener('click', (e) => {
    const el = e.target.closest('[data-jump-sym]');
    if (!el) return;
    selectedSym = el.dataset.jumpSym;
    switchTab('market');
  });

  // Controls
  document.getElementById('btn-refresh-live').addEventListener('click', () => fetchLiveOverlayOnce());
  document.getElementById('btn-settle-today').addEventListener('click', async () => {
    const ds = await fetchRealHistory(getHistoryFetchDays('live_daily'));
    const res = runLiveDailyCatchUp(state, ds, true);
    renderActiveTab();
    if (res.processedDays > 0) await persistIncremental(res.newTrades, res.newLogs);
  });

  document.getElementById('btn-step-1').addEventListener('click', () => stepDays(1));
  document.getElementById('btn-step-5').addEventListener('click', () => stepDays(5));
  document.getElementById('btn-step-20').addEventListener('click', () => stepDays(20));
  document.getElementById('btn-run-all').addEventListener('click', async () => {
    stopAutoPlay();
    const newTrades = [];
    const newLogs = [];
    let res;
    do {
      res = stepOneBacktestDay(state);
      if (res.ok) {
        newTrades.push(...res.newTrades);
        if (res.newDailyLog) newLogs.push(res.newDailyLog);
      }
    } while (res.ok && !res.eof);
    renderActiveTab();
    await persistFullReset();
  });

  document.getElementById('btn-play').addEventListener('click', () => {
    if (playTimer) { stopAutoPlay(); return; }
    const speed = parseInt(document.getElementById('sel-speed').value, 10) || 400;
    document.getElementById('btn-play').textContent = '⏸ Tạm dừng';
    playTimer = setInterval(() => { stepDays(1); }, speed);
  });

  document.getElementById('chk-auto-bot').addEventListener('change', (e) => {
    state.config.autoBot = e.target.checked;
    persistIncremental([], []);
  });
  document.getElementById('sel-strategy-quick').addEventListener('change', (e) => {
    state.config.strategy = e.target.value;
    document.getElementById('cfg-strategy').value = e.target.value;
    scoreAllStocks(state);
    saveProLocalExtras(getAccountKey(), state);
    renderActiveTab();
    persistIncremental([], []);
  });
  document.getElementById('sel-scenario').addEventListener('change', (e) => initScenario(e.target.value));
  document.getElementById('btn-reset').addEventListener('click', () => initScenario(state.config.scenario));

  // Lab
  document.getElementById('btn-run-compare').addEventListener('click', runLabComparison);
  document.getElementById('btn-run-factors').addEventListener('click', runLabFactors);

  // Market & Chart
  document.getElementById('sel-chart-sym').addEventListener('change', (e) => { selectedSym = e.target.value; renderMarket(); });
  document.getElementById('btn-sub-rsi').addEventListener('click', () => {
    subChartMode = 'rsi';
    document.getElementById('btn-sub-rsi').className = 'btn btn-primary';
    document.getElementById('btn-sub-macd').className = 'btn';
    renderMarket();
  });
  document.getElementById('btn-sub-macd').addEventListener('click', () => {
    subChartMode = 'macd';
    document.getElementById('btn-sub-macd').className = 'btn btn-primary';
    document.getElementById('btn-sub-rsi').className = 'btn';
    renderMarket();
  });
  document.getElementById('tbody-scanner').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-sym]');
    if (!tr) return;
    selectedSym = tr.dataset.sym;
    renderMarket();
  });
  document.getElementById('inp-mkt-search').addEventListener('input', renderMarket);
  document.getElementById('sel-sector-filter').addEventListener('change', renderMarket);

  // Order ticket
  const btnBuy = document.getElementById('btn-side-buy');
  const btnSell = document.getElementById('btn-side-sell');
  btnBuy.addEventListener('click', () => { manualSide = 'BUY'; btnBuy.className = 'btn btn-success'; btnSell.className = 'btn'; renderOrderEstimate(); });
  btnSell.addEventListener('click', () => { manualSide = 'SELL'; btnSell.className = 'btn btn-danger'; btnBuy.className = 'btn'; renderOrderEstimate(); });
  document.getElementById('inp-order-qty').addEventListener('input', renderOrderEstimate);
  document.querySelectorAll('.pct-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pct = Number(btn.dataset.pct);
      const st = state.stocks[selectedSym];
      if (!st?.ind) return;
      let qty = 0;
      if (manualSide === 'BUY') {
        qty = Math.floor((state.cash * pct) / (st.ind.latest.price * (1 + state.config.feeRate)) / 100) * 100;
      } else {
        const h = getHoldingSummary(state, selectedSym);
        qty = h ? Math.floor((h.availQty * pct) / 100) * 100 : 0;
      }
      document.getElementById('inp-order-qty').value = qty >= 100 ? qty : 0;
      renderOrderEstimate();
    });
  });

  document.getElementById('btn-submit-order').addEventListener('click', async () => {
    const qty = parseInt(document.getElementById('inp-order-qty').value, 10) || 0;
    const msgEl = document.getElementById('order-msg');
    const res = manualSide === 'BUY'
      ? executeBuy(state, selectedSym, qty, 'TAY', 'Đặt lệnh mua thủ công')
      : executeSell(state, selectedSym, qty, 'TAY', 'Đặt lệnh bán thủ công');
    msgEl.textContent = res.msg;
    msgEl.className = res.ok ? 'vn-up' : 'vn-down';
    if (res.ok) {
      const log = updateCurrentDayLogAfterManual(state, 1);
      renderActiveTab();
      await persistIncremental([res.trade], [log]);
    }
  });

  // Portfolio quick sell
  document.getElementById('tbody-holdings').addEventListener('click', async (e) => {
    const btn = e.target.closest('.btn-quick-sell');
    if (!btn) return;
    const sym = btn.dataset.sym;
    const h = getHoldingSummary(state, sym);
    if (!h || h.availQty < 100) return;
    const res = executeSell(state, sym, h.availQty, 'TAY', 'Bán nhanh từ tab Danh mục');
    if (res.ok) {
      const log = updateCurrentDayLogAfterManual(state, 1);
      renderActiveTab();
      await persistIncremental([res.trade], [log]);
    }
  });

  // Trades filters & exports
  document.getElementById('sel-trade-side').addEventListener('change', renderTradesAndDaily);
  document.getElementById('inp-trade-sym').addEventListener('input', renderTradesAndDaily);
  document.getElementById('btn-export-trades').addEventListener('click', () => {
    downloadCSV('vnquant_trades.csv', ['STT', 'Ngay', 'MaCP', 'Lenh', 'Nguon', 'KL', 'Gia', 'GiaTri', 'Phi', 'Thue', 'LaiLo', 'Pct', 'LyDo'],
      state.trades.map((t) => [t.seqId, t.dateStr, t.sym, t.side, t.source, t.qty, t.price, t.gross, t.fee, t.tax, t.realizedPnL ?? '', t.realizedPct ?? '', t.reason]));
  });
  document.getElementById('btn-export-daily').addEventListener('click', () => {
    downloadCSV('vnquant_daily.csv', ['Phien', 'Ngay', 'VNIndex', 'NAV', 'Cash', 'StockValue', 'DailyPnL', 'DailyPct', 'CumPct', 'DrawdownPct', 'ExposurePct'],
      state.dailyLog.map((d) => [d.day, d.dateStr, d.vnIndex, d.nav, d.cash, d.stockValue, d.dailyPnL, d.dailyPct, d.cumPct, d.drawdownPct, d.exposurePct]));
  });

  // Config
  document.querySelectorAll('.cap-preset').forEach((btn) => {
    btn.addEventListener('click', () => { document.getElementById('cfg-capital').value = btn.dataset.cap; });
  });
  document.getElementById('btn-apply-cfg').addEventListener('click', async () => {
    readConfigInputs();
    scoreAllStocks(state);
    saveProLocalExtras(getAccountKey(), state);
    document.getElementById('cfg-status').textContent = 'Đã lưu cấu hình Pro v2 (giữ nguyên tài khoản).';
    renderActiveTab();
    await persistIncremental([], []);
  });
  document.getElementById('btn-fast-2y').addEventListener('click', async () => {
    readConfigInputs();
    saveProLocalExtras(getAccountKey(), state);
    await initScenario('real_480', true);
    document.getElementById('cfg-status').textContent = 'Đã chạy xong Backtest thật 2 năm (480 phiên)! Chuyển sang tab Tear Sheet Pro để xem chi tiết.';
    switchTab('tearsheet');
  });

  // CSV upload
  document.getElementById('inp-csv-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseUploadedCSV(text);
      const warmupDs = await fetchRealHistory(60);
      initRealBacktest(state, warmupDs);
      state.customCsvMode = true;
      state.customCsvSeries = parsed;
      state.customCsvCursor = 0;
      state.realTotalDays = parsed.dates.length;
      state.latestCommentary = `Đã nạp CSV tùy chỉnh (${parsed.dates.length} phiên). Bấm +1/+5/Chạy hết kỳ để mô phỏng.`;
      renderActiveTab();
    } catch (err) {
      document.getElementById('cfg-status').textContent = 'Lỗi đọc CSV: ' + (err?.message || err);
    }
  });
  document.getElementById('btn-sample-csv').addEventListener('click', () => {
    downloadCSV('vnquant_sample.csv', ['Date', 'Symbol', 'Open', 'High', 'Low', 'Close', 'Volume'], [
      ['2026-12-01', 'FPT', 130000, 132000, 129500, 131500, 2100000],
      ['2026-12-01', 'VCB', 92000, 93000, 91500, 92500, 1500000]
    ]);
  });

  // Auth
  const handleSignIn = async () => {
    const res = await signInWithGoogle();
    if (res?.fallbackUrl) {
      document.getElementById('auth-fallback-link').href = res.fallbackUrl;
      document.getElementById('auth-fallback-banner').classList.remove('hidden');
    }
  };
  document.getElementById('btn-google-signin').addEventListener('click', handleSignIn);
  document.getElementById('btn-signout').addEventListener('click', () => signOutUser());
  document.getElementById('btn-save-cloud').addEventListener('click', async () => {
    if (!auth.currentUser) { await handleSignIn(); return; }
    await persistIncremental([], []);
  });
}

async function boot() {
  bindEvents();
  loadProLocalExtras('guest', state);
  syncConfigInputs();

  try {
    const ds = await fetchRealHistory(getHistoryFetchDays(state.config.scenario));
    if (isLiveDailyMode(state.config.scenario)) {
      initLiveDailyAccount(state, ds);
      renderActiveTab();
      fetchLiveOverlayOnce();
    } else {
      initRealBacktest(state, ds);
      renderActiveTab();
    }
  } catch (err) {
    document.getElementById('ov-commentary').textContent = 'Không thể kết nối API dữ liệu thật HOSE: ' + (err?.message || err);
  }

  subscribeAuth(async (user) => {
    const btnIn = document.getElementById('btn-google-signin');
    const chip = document.getElementById('user-chip');
    if (user) {
      btnIn.classList.add('hidden');
      chip.classList.remove('hidden');
      document.getElementById('user-name').textContent = user.displayName || user.email || 'Trader';
      const av = document.getElementById('user-avatar');
      if (user.photoURL) { av.src = user.photoURL; av.classList.remove('hidden'); }
      setSyncStatus('Đang tải dữ liệu Cloud...', 'muted');
      try {
        const cloud = await loadUserAccount(user.uid);
        if (cloud.portfolio) {
          const scen = isValidScenario(cloud.portfolio.scenario) ? cloud.portfolio.scenario : 'live_daily';
          const ds = await fetchRealHistory(getHistoryFetchDays(scen));
          restoreFromCloudData(state, cloud.portfolio, cloud.trades, cloud.dailyLogs, ds);
          loadProLocalExtras(user.uid, state);
          scoreAllStocks(state);
          syncConfigInputs();
          setSyncStatus('Đã đồng bộ Cloud', 'up');
        } else {
          await persistFullReset();
        }
        renderActiveTab();
      } catch (err) {
        console.error('Load cloud error:', err);
        setSyncStatus('Lỗi tải Cloud', 'down');
      }
    } else {
      btnIn.classList.remove('hidden');
      chip.classList.add('hidden');
      setSyncStatus('Chế độ dùng thử', 'muted');
    }
  });
}

boot();
