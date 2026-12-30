import './styles.css';
import {
  STOCK_UNIVERSE,
  SELL_TAX_RATE,
  analyzeMarketRegime,
  applyLiveQuotesOverlay,
  buildPortfolioDoc,
  createEngineState,
  executeBuy,
  executeSell,
  formatPrice,
  formatShortVND,
  formatVND,
  getHistoryFetchDays,
  getHoldingSummary,
  getPortfolioSnapshot,
  initLiveDailyAccount,
  initRealBacktest,
  isLiveDailyMode,
  isValidScenario,
  parseUploadedCSV,
  restoreFromCloudData,
  runLiveDailyCatchUp,
  scoreAllStocks,
  serializeDailyLogDoc,
  serializeTradeDoc,
  stepOneBacktestDay,
  updateCurrentDayLogAfterManual
} from './engine.js';
import {
  auth,
  loadUserAccount,
  normalizeLocalhostOrigin,
  replaceFullAccountInCloud,
  saveAccountIncremental,
  signInWithGoogle,
  signOutUser,
  subscribeAuth
} from './firebase.js';

normalizeLocalhostOrigin();

const state = createEngineState();
const datasetCache = new Map();
let selectedSym = 'FPT';
let manualSide = 'BUY';
let activeTab = 'overview';
let playTimer = null;
let livePollTimer = null;
let currentUser = null;
let syncBusy = false;
let equityHoverIdx = -1;
let stockHoverIdx = -1;
let dailyHoverIdx = -1;

// =========================================================================
// LIVE & HISTORICAL HOSE DATA FETCHING
// =========================================================================
function setSourceBadge(text, tone = 'up') {
  const el = document.getElementById('source-badge');
  if (!el) return;
  el.textContent = text;
  el.className = `badge ${tone === 'up' ? 'badge-up' : tone === 'down' ? 'badge-down' : 'muted'}`;
}

function updateToolbarModeVisibility() {
  const isLive = isLiveDailyMode(state.config.scenario) && !state.customCsvMode;
  document.getElementById('live-controls').classList.toggle('hidden', !isLive);
  document.getElementById('backtest-controls').classList.toggle('hidden', isLive);
}

function updateLiveMetaPills() {
  const meta = state.liveMeta;
  const phaseEl = document.getElementById('live-phase-label');
  const breadthEl = document.getElementById('live-breadth-pill');
  if (!meta) return;

  const timePart = meta.latestTime || meta.clock?.vnTime || '';
  const phaseLabel = meta.clock?.phaseLabel || 'HOSE';
  phaseEl.textContent = timePart ? `${timePart} · ${phaseLabel}` : phaseLabel;

  if (meta.breadth && (meta.breadth.advances > 0 || meta.breadth.declines > 0)) {
    breadthEl.classList.remove('hidden');
    breadthEl.innerHTML = `<span class="vn-up">▲ ${meta.breadth.advances}</span> · <span class="vn-down">▼ ${meta.breadth.declines}</span> · <span class="vn-ceil">CE ${meta.breadth.ceilingStocks}</span> · <span class="vn-floor">FL ${meta.breadth.floorStocks}</span>`;
  }
}

async function fetchRealHistoryDataset(days, bypassCache = false) {
  if (!bypassCache && datasetCache.has(days)) {
    return datasetCache.get(days);
  }
  const res = await fetch(`/api/market-history?days=${days}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (!data || !Array.isArray(data.vnIndex) || data.vnIndex.length < 55) {
    throw new Error('Không tải được dữ liệu thị trường HOSE.');
  }
  datasetCache.set(days, data);
  return data;
}

async function fetchLiveQuotes() {
  const res = await fetch('/api/market-live', { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
}

function stopLivePolling() {
  if (livePollTimer) {
    clearInterval(livePollTimer);
    livePollTimer = null;
  }
}

function startLivePolling() {
  stopLivePolling();
  if (!isLiveDailyMode(state.config.scenario) || state.customCsvMode) return;
  livePollTimer = setInterval(() => {
    refreshLiveNow(false);
  }, 30000); // Auto-refresh live HOSE prices every 30 seconds
}

async function refreshLiveNow(manualClick = false) {
  if (!isLiveDailyMode(state.config.scenario) || state.customCsvMode) return;
  const btn = document.getElementById('btn-refresh-live');
  if (manualClick && btn) btn.textContent = 'Đang cập nhật...';
  try {
    const live = await fetchLiveQuotes();
    applyLiveQuotesOverlay(state, live);

    // If a brand-new official EOD session has finished while the page is open, auto-run Bot catch-up!
    if (live.isOfficialEodReady && live.latestIso > state.lastProcessedIso) {
      const freshDs = await fetchRealHistoryDataset(getHistoryFetchDays('live_daily'), true);
      const caught = runLiveDailyCatchUp(state, freshDs, false);
      if (caught.processedDays > 0 && auth.currentUser) {
        await persistIncremental(caught.newTrades, caught.newLogs);
      }
    }

    updateLiveMetaPills();
    const badgeTxt = live.clock?.isTradingLive
      ? `● LIVE HOSE (${live.latestTime || live.clock.vnTime})`
      : `● LIVE HOSE · Chốt ${live.latestDateStr}`;
    setSourceBadge(badgeTxt, 'up');
    renderAll();
  } catch (err) {
    console.error('Live refresh error:', err);
    if (manualClick) setSourceBadge('Mất kết nối tạm thời với HOSE', 'down');
  } finally {
    if (manualClick && btn) btn.textContent = '↻ Cập nhật giá Live';
  }
}

async function initializeForCurrentScenario() {
  stopAutoPlay();
  stopLivePolling();
  const scen = isValidScenario(state.config.scenario) ? state.config.scenario : 'live_daily';
  state.config.scenario = scen;
  document.getElementById('sel-scenario').value = scen;
  updateToolbarModeVisibility();

  const days = getHistoryFetchDays(scen);
  setSourceBadge('Đang kết nối dữ liệu thật HOSE...', 'muted');
  try {
    const ds = await fetchRealHistoryDataset(days, isLiveDailyMode(scen));
    if (isLiveDailyMode(scen)) {
      initLiveDailyAccount(state, ds);
      updateLiveMetaPills();
      const isLiveNow = ds.liveMeta?.clock?.isTradingLive;
      setSourceBadge(
        isLiveNow ? `● LIVE HOSE (${ds.liveMeta?.latestTime || ''})` : `● LIVE HOSE · Phiên ${ds.endDate}`,
        'up'
      );
      startLivePolling();
    } else {
      initRealBacktest(state, ds);
      setSourceBadge(`Backtest Thật HOSE · ${ds.startDate} → ${ds.endDate}`, 'up');
    }
    renderAll();
    return true;
  } catch (err) {
    console.error('Failed to load real HOSE market data:', err);
    setSourceBadge('Lỗi kết nối dữ liệu HOSE — bấm Làm mới để thử lại', 'down');
    document.getElementById('expert-commentary').textContent =
      'Không thể tải dữ liệu trực tuyến từ sàn HOSE lúc này. Vui lòng kiểm tra kết nối mạng và bấm nút Khởi tạo lại.';
    return false;
  }
}

// =========================================================================
// SYNC STATUS & AUTH UI
// =========================================================================
function setSyncStatus(text, tone = 'muted') {
  const el = document.getElementById('sync-status');
  el.textContent = text;
  el.className = `badge ${tone === 'up' ? 'badge-up' : tone === 'down' ? 'badge-down' : 'muted'}`;
}

function showAuthFallback(message, url) {
  const banner = document.getElementById('auth-fallback-banner');
  document.getElementById('auth-fallback-text').textContent = message;
  document.getElementById('auth-fallback-link').href = url;
  banner.classList.remove('hidden');
}

function hideAuthFallback() {
  document.getElementById('auth-fallback-banner').classList.add('hidden');
}

function updateAuthUI(user) {
  const btnSignIn = document.getElementById('btn-google-signin');
  const userChip = document.getElementById('user-chip');
  const userName = document.getElementById('user-name');
  const userAvatar = document.getElementById('user-avatar');
  const btnSave = document.getElementById('btn-save-cloud');

  if (user) {
    hideAuthFallback();
    btnSignIn.classList.add('hidden');
    userChip.classList.remove('hidden');
    userName.textContent = user.displayName || user.email || 'Tài khoản';
    if (user.photoURL) {
      userAvatar.src = user.photoURL;
      userAvatar.classList.remove('hidden');
    } else {
      userAvatar.classList.add('hidden');
    }
    btnSave.textContent = 'Đồng bộ ngay';
  } else {
    btnSignIn.classList.remove('hidden');
    userChip.classList.add('hidden');
    btnSave.textContent = 'Lưu tài khoản';
    setSyncStatus('Chế độ dùng thử (chưa lưu)', 'muted');
  }
}

async function persistIncremental(newTrades, updatedLogs) {
  const u = auth.currentUser;
  if (!u || state.customCsvMode || !state.vnIndex.length) return;
  syncBusy = true;
  setSyncStatus('Đang lưu...', 'muted');
  try {
    const pDoc = buildPortfolioDoc(state, u.uid);
    const tDocs = newTrades.map((t) => serializeTradeDoc(t, u.uid));
    const lDocs = updatedLogs.map((l) => serializeDailyLogDoc(l, u.uid));
    await saveAccountIncremental(u.uid, pDoc, tDocs, lDocs);
    setSyncStatus(`Đã lưu · ${pDoc.currentDateStr}`, 'up');
  } catch (err) {
    console.error(err);
    setSyncStatus('Lỗi đồng bộ dữ liệu', 'down');
  } finally {
    syncBusy = false;
  }
}

async function persistFullState() {
  const u = auth.currentUser;
  if (!u || state.customCsvMode || !state.vnIndex.length) return;
  syncBusy = true;
  setSyncStatus('Đang đồng bộ toàn bộ...', 'muted');
  try {
    const pDoc = buildPortfolioDoc(state, u.uid);
    const tDocs = state.trades.map((t) => serializeTradeDoc(t, u.uid));
    const lDocs = state.dailyLog.map((l) => serializeDailyLogDoc(l, u.uid));
    await replaceFullAccountInCloud(u.uid, pDoc, tDocs, lDocs);
    setSyncStatus(`Đã lưu tài khoản · ${pDoc.currentDateStr}`, 'up');
  } catch (err) {
    console.error(err);
    setSyncStatus('Lỗi đồng bộ dữ liệu', 'down');
  } finally {
    syncBusy = false;
  }
}

async function handleSignInAndOptionallySave(saveAfterSignIn = false) {
  const res = await signInWithGoogle();
  if (res.redirected) return;
  if (!res.user) {
    if (res.fallbackUrl) {
      showAuthFallback(
        'Trình duyệt chặn cửa sổ đăng nhập Google hoặc đang chạy trong khung xem trước. Vui lòng mở trực tiếp trên trình duyệt:',
        res.fallbackUrl
      );
    } else if (res.errorMessage) {
      setSyncStatus('Đăng nhập chưa hoàn tất', 'down');
    }
    return;
  }
  currentUser = res.user;
  updateAuthUI(currentUser);
  if (saveAfterSignIn) {
    await persistFullState();
  }
}

function syncConfigInputsFromState() {
  document.getElementById('cfg-capital').value = state.config.initialCapital;
  document.getElementById('cfg-sl').value = state.config.stopLossPct;
  document.getElementById('cfg-tp').value = state.config.takeProfitPct;
  document.getElementById('cfg-trail').value = state.config.trailingStopPct;
  document.getElementById('cfg-max-weight').value = state.config.maxStockWeightPct;
  document.getElementById('cfg-max-pos').value = state.config.maxPositions;
  document.getElementById('cfg-fee').value = +(state.config.feeRate * 100).toFixed(2);
  document.getElementById('cfg-cash-yield').value = Number(state.config.cashYieldPct ?? 4.0);
  document.getElementById('cfg-regime-filter').checked = state.config.regimeFilter;
  document.getElementById('chk-auto-bot').checked = state.config.autoBot;
  document.getElementById('sel-strategy-quick').value = state.config.strategy;
  document.getElementById('sel-scenario').value = state.config.scenario;
  updateToolbarModeVisibility();
}

// =========================================================================
// RENDERING
// =========================================================================
function getVnColorClass(price, ref, ceil, floor) {
  if (price >= ceil) return 'vn-ceil';
  if (price <= floor) return 'vn-floor';
  if (price > ref) return 'vn-up';
  if (price < ref) return 'vn-down';
  return 'vn-ref';
}

function getThemeColors() {
  const cs = getComputedStyle(document.documentElement);
  const g = (v, fb) => cs.getPropertyValue(v).trim() || fb;
  return {
    fg: g('--fg', '#eaf0f8'),
    muted: g('--muted', '#8ea0b8'),
    border: g('--border', '#233044'),
    primary: g('--primary', '#2563eb'),
    up: g('--up', '#10b981'),
    down: g('--down', '#ef4444'),
    c1: g('--chart-1', '#3b82f6'),
    c2: g('--chart-2', '#06b6d4'),
    c3: g('--chart-3', '#f59e0b')
  };
}

function renderAll() {
  if (!state.dailyLog.length || !state.vnIndex.length) return;
  renderHeaderAndKPIs();
  renderOverview();
  renderMarketTable();
  renderStockChart();
  renderManualTicket();
  renderPortfolio();
  renderTrades();
  renderDailyJournal();
  drawEquityChart();
  drawDailyPnLChart();
}

function renderHeaderAndKPIs() {
  const latestDay = state.dailyLog[state.dailyLog.length - 1];
  const regime = analyzeMarketRegime(state);
  const vn = state.vnIndex[state.vnIndex.length - 1];

  const sessText = isLiveDailyMode(state.config.scenario)
    ? `Live · ${state.dailyLog.length} phiên`
    : (state.realTotalDays > 0 ? `Ngày ${state.dayIndex}/${state.realTotalDays}` : `Ngày ${state.dayIndex}`);
  document.getElementById('hdr-session').textContent = sessText;
  document.getElementById('hdr-date').textContent = vn.dateStr;
  document.getElementById('hdr-vnindex').textContent = vn.close.toFixed(2);
  const vnChgEl = document.getElementById('hdr-vnindex-chg');
  vnChgEl.textContent = `${vn.chgPct >= 0 ? '+' : ''}${vn.chgPct.toFixed(2)}%`;
  vnChgEl.className = vn.chgPct > 0 ? 'vn-up' : vn.chgPct < 0 ? 'vn-down' : 'vn-ref';

  const regEl = document.getElementById('regime-badge');
  regEl.textContent = regime.label;
  regEl.className = `badge ${regime.tone}`;

  document.getElementById('kpi-init-cap').textContent = `Vốn ${formatShortVND(state.config.initialCapital)}`;
  document.getElementById('kpi-nav').textContent = formatVND(latestDay.nav);

  const totPnlEl = document.getElementById('kpi-total-pnl');
  totPnlEl.textContent = `${latestDay.cumPnL >= 0 ? '+' : ''}${formatVND(latestDay.cumPnL)} (${latestDay.cumPct >= 0 ? '+' : ''}${latestDay.cumPct.toFixed(2)}%)`;
  totPnlEl.className = `kpi-sub ${latestDay.cumPnL > 0 ? 'vn-up' : latestDay.cumPnL < 0 ? 'vn-down' : 'muted'}`;

  const dPnlEl = document.getElementById('kpi-daily-pnl');
  dPnlEl.textContent = `${latestDay.dailyPnL >= 0 ? '+' : ''}${formatVND(latestDay.dailyPnL)}`;
  dPnlEl.className = `kpi-val ${latestDay.dailyPnL > 0 ? 'vn-up' : latestDay.dailyPnL < 0 ? 'vn-down' : ''}`;

  const dPctEl = document.getElementById('kpi-daily-pct');
  dPctEl.textContent = `${latestDay.dailyPct >= 0 ? '+' : ''}${latestDay.dailyPct.toFixed(2)}% · ${latestDay.tradesCount} lệnh trong phiên`;
  dPctEl.className = `kpi-sub ${latestDay.dailyPnL > 0 ? 'vn-up' : latestDay.dailyPnL < 0 ? 'vn-down' : 'muted'}`;

  const snap = getPortfolioSnapshot(state);
  document.getElementById('kpi-cash').textContent = formatVND(snap.cash);
  document.getElementById('kpi-exposure-pct').textContent = `CP: ${snap.exposurePct.toFixed(1)}%`;
  const yieldTxt = state.totalCashYield > 0 ? ` · Lãi tiền mặt: +${formatShortVND(state.totalCashYield)}` : '';
  document.getElementById('kpi-stock-val').textContent = `CP: ${formatShortVND(snap.stockValue)} (${snap.positions.length} mã)${yieldTxt}`;

  const closed = state.trades.filter((t) => t.side === 'SELL');
  const wins = closed.filter((t) => t.realizedPnL > 0);
  const losses = closed.filter((t) => t.realizedPnL <= 0);
  const grossWin = wins.reduce((a, b) => a + b.realizedPnL, 0);
  const grossLoss = Math.abs(losses.reduce((a, b) => a + b.realizedPnL, 0));
  const winRate = closed.length ? (wins.length / closed.length) * 100 : null;
  const pf = grossLoss > 0 ? (grossWin / grossLoss).toFixed(2) : (grossWin > 0 ? '∞' : '--');

  document.getElementById('kpi-winrate').textContent = winRate === null ? '--%' : `${winRate.toFixed(1)}%`;
  document.getElementById('kpi-pf').textContent = `${closed.length} lệnh chốt · PF: ${pf}`;

  const vnBase = state.dailyLog[0].vnIndex;
  const vnCumPct = ((latestDay.vnIndex - vnBase) / vnBase) * 100;
  const alpha = latestDay.cumPct - vnCumPct;
  const alphaEl = document.getElementById('kpi-alpha');
  alphaEl.textContent = `${alpha >= 0 ? '+' : ''}${alpha.toFixed(2)}%`;
  alphaEl.className = `kpi-val ${alpha > 0 ? 'vn-up' : alpha < 0 ? 'vn-down' : ''}`;

  const maxDd = state.dailyLog.reduce((min, r) => Math.min(min, r.drawdownPct), 0);
  document.getElementById('kpi-maxdd').textContent = `Max Drawdown: ${maxDd.toFixed(2)}%`;

  document.getElementById('tab-pos-count').textContent = snap.positions.length;
  document.getElementById('tab-trade-count').textContent = state.trades.length;
  document.getElementById('tab-day-count').textContent = state.dailyLog.length;
}

function renderOverview() {
  const vn = state.vnIndex[state.vnIndex.length - 1];
  document.getElementById('brief-date').textContent = vn.dateStr;
  document.getElementById('expert-commentary').textContent = state.latestCommentary;

  const snap = getPortfolioSnapshot(state);
  const cashPct = snap.nav > 0 ? (snap.cash / snap.nav) * 100 : 100;
  document.getElementById('alloc-summary').textContent = `Tiền mặt ${cashPct.toFixed(1)}% · CP ${snap.exposurePct.toFixed(1)}%`;

  const allocRows = [
    { label: 'Tiền mặt (Sức mua)', pct: cashPct, val: snap.cash, color: 'var(--muted)' },
    ...snap.positions.sort((a, b) => b.mktVal - a.mktVal).map((p, i) => ({
      label: `${p.sym} (${p.pnlPct >= 0 ? '+' : ''}${p.pnlPct.toFixed(1)}%)`,
      pct: (p.mktVal / snap.nav) * 100,
      val: p.mktVal,
      color: `var(--chart-${(i % 5) + 1})`
    }))
  ];

  document.getElementById('alloc-bars').innerHTML = allocRows.map((r) => `
    <div>
      <div class="panel-header tabular-nums">
        <strong>${r.label}</strong>
        <span class="muted">${formatShortVND(r.val)} (${r.pct.toFixed(1)}%)</span>
      </div>
      <div class="progress-track">
        <div class="progress-fill" style="width:${Math.max(1, r.pct)}%;background:${r.color};"></div>
      </div>
    </div>
  `).join('');

  const recentEl = document.getElementById('recent-orders');
  if (state.trades.length === 0) {
    recentEl.innerHTML = isLiveDailyMode(state.config.scenario)
      ? '<div class="muted" style="text-align:center;padding:16px 0;">Chưa có lệnh nào khớp. Bấm <strong>⚡ Chốt phiên &amp; Chạy Bot hôm nay</strong> để Bot quét ngay phiên hiện tại, hoặc sang ngày mai sau 14:50 hệ thống sẽ tự khớp lệnh thật!</div>'
      : '<div class="muted" style="text-align:center;padding:16px 0;">Chưa có lệnh nào. Bấm <strong>+1 Phiên</strong>, <strong>⚡ Chạy hết kỳ</strong> hoặc <strong>▶ Chạy Tự Động</strong> để kiểm chứng lịch sử thật.</div>';
  } else {
    const last5 = [...state.trades].reverse().slice(0, 5);
    recentEl.innerHTML = last5.map((t) => `
      <div class="info-box" style="padding:9px 11px;">
        <div class="panel-header tabular-nums">
          <div class="row-group">
            <span class="badge ${t.side === 'BUY' ? 'badge-up' : 'badge-down'}">${t.side === 'BUY' ? 'MUA' : 'BÁN'}</span>
            <strong>${t.sym}</strong>
            <span>${t.qty.toLocaleString('vi-VN')} cp @ ${formatPrice(t.price)}</span>
          </div>
          <span class="muted">${t.dateStr}</span>
        </div>
        <div class="panel-header" style="margin-top:5px;">
          <span class="muted">${t.reason}</span>
          ${t.realizedPnL !== null ? `<strong class="tabular-nums ${t.realizedPnL >= 0 ? 'vn-up' : 'vn-down'}">${t.realizedPnL >= 0 ? '+' : ''}${formatShortVND(t.realizedPnL)} (${t.realizedPct >= 0 ? '+' : ''}${t.realizedPct.toFixed(1)}%)</strong>` : ''}
        </div>
      </div>
    `).join('');
  }

  const top6 = STOCK_UNIVERSE.map((m) => state.stocks[m.sym]).sort((a, b) => b.score - a.score).slice(0, 6);
  document.getElementById('top-signals').innerHTML = top6.map((st) => {
    const L = st.ind.latest;
    const cCls = getVnColorClass(L.price, L.ref, L.ceil, L.floor);
    return `
      <div class="info-box row-click panel-header" style="padding:8px 11px;" data-open-sym="${st.meta.sym}">
        <div class="row-group">
          <strong style="width:40px;">${st.meta.sym}</strong>
          <span class="muted">${st.meta.sector}</span>
          <strong class="tabular-nums ${cCls}">${formatPrice(L.price)} (${L.chgPct >= 0 ? '+' : ''}${L.chgPct.toFixed(2)}%)</strong>
        </div>
        <div class="row-group tabular-nums">
          <span class="muted">RSI ${L.rsi.toFixed(0)}</span>
          <span class="badge ${st.score >= 74 ? 'vn-up' : st.score <= 35 ? 'vn-down' : ''}">${st.score}/100</span>
        </div>
      </div>
    `;
  }).join('');

  document.querySelectorAll('[data-open-sym]').forEach((el) => {
    el.addEventListener('click', () => {
      selectedSym = el.dataset.openSym;
      switchTab('market');
      renderMarketTable();
      renderStockChart();
      renderManualTicket();
    });
  });
}

function renderMarketTable() {
  const filterSec = document.getElementById('filter-sector').value;
  const rows = STOCK_UNIVERSE
    .map((m) => state.stocks[m.sym])
    .filter((st) => filterSec === 'ALL' || st.meta.sector === filterSec)
    .sort((a, b) => b.score - a.score);

  document.getElementById('tbody-market').innerHTML = rows.map((st) => {
    const L = st.ind.latest;
    const cCls = getVnColorClass(L.price, L.ref, L.ceil, L.floor);
    const isSel = st.meta.sym === selectedSym;
    const isHeld = !!state.holdings[st.meta.sym];
    const sigCls = st.signal === 'MUA MẠNH' ? 'vn-up' : st.signal === 'THEO DÕI MUA' ? 'vn-up' : st.signal === 'YẾU / BÁN' ? 'vn-down' : 'muted';
    const tag = L.price >= L.ceil ? '<span class="badge-ceil">CE</span>' : L.price <= L.floor ? '<span class="badge-floor">FL</span>' : '';

    return `
      <tr class="row-click ${isSel ? 'row-selected' : ''}" data-select-sym="${st.meta.sym}">
        <td><strong>${st.meta.sym}</strong> ${isHeld ? '<span class="badge badge-up" style="padding:1px 6px;font-size:11px;">Đang giữ</span>' : ''}</td>
        <td class="muted">${st.meta.sector}</td>
        <td class="text-right vn-ref">${formatPrice(L.ref)}</td>
        <td class="text-right ${cCls}"><strong>${formatPrice(L.price)}</strong>${tag}</td>
        <td class="text-right ${cCls}"><strong>${L.chgPct >= 0 ? '+' : ''}${L.chgPct.toFixed(2)}%</strong></td>
        <td class="text-right">${(L.volume / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 0 })}</td>
        <td class="text-right" style="${L.volRatio >= 1.4 ? 'font-weight:700;color:var(--chart-1);' : ''}">${L.volRatio.toFixed(2)}x</td>
        <td class="text-right ${L.rsi > 72 ? 'vn-down' : L.rsi < 35 ? 'vn-up' : ''}">${L.rsi.toFixed(1)}</td>
        <td class="text-right ${L.macdHist >= 0 ? 'vn-up' : 'vn-down'}">${L.macdHist >= 0 ? '+' : ''}${L.macdHist.toFixed(0)}</td>
        <td class="text-right"><strong>${st.score}</strong></td>
        <td class="${sigCls}"><strong>${st.signal}</strong></td>
      </tr>
    `;
  }).join('');

  document.querySelectorAll('[data-select-sym]').forEach((tr) => {
    tr.addEventListener('click', () => {
      selectedSym = tr.dataset.selectSym;
      renderMarketTable();
      renderStockChart();
      renderManualTicket();
    });
  });
}

function renderManualTicket() {
  const st = state.stocks[selectedSym];
  const L = st.ind.latest;
  const sum = getHoldingSummary(state, selectedSym);

  document.getElementById('manual-sym').textContent = selectedSym;
  document.getElementById('manual-price').textContent = formatVND(L.price);
  document.getElementById('manual-cash').textContent = formatVND(state.cash);
  document.getElementById('manual-held').textContent = sum
    ? `${sum.totalQty.toLocaleString('vi-VN')} / ${sum.availQty.toLocaleString('vi-VN')} cp`
    : '0 / 0 cp';

  const qty = Math.max(0, Math.floor((parseInt(document.getElementById('manual-qty').value, 10) || 0) / 100) * 100);
  const gross = qty * L.price;
  const fee = Math.round(gross * state.config.feeRate);
  const tax = manualSide === 'SELL' ? Math.round(gross * SELL_TAX_RATE) : 0;
  const total = manualSide === 'BUY' ? gross + fee : gross - fee - tax;

  document.getElementById('manual-est-val').textContent = formatVND(gross);
  document.getElementById('manual-est-fee').textContent = formatVND(fee + tax);
  document.getElementById('manual-est-total').textContent = formatVND(total);

  const btnBuy = document.getElementById('btn-side-buy');
  const btnSell = document.getElementById('btn-side-sell');
  const btnSub = document.getElementById('btn-submit-manual');
  if (manualSide === 'BUY') {
    btnBuy.className = 'btn btn-success';
    btnSell.className = 'btn';
    btnSub.textContent = `Xác Nhận Đặt Lệnh MUA ${selectedSym}`;
  } else {
    btnSell.className = 'btn btn-danger';
    btnBuy.className = 'btn';
    btnSub.textContent = `Xác Nhận Đặt Lệnh BÁN ${selectedSym}`;
  }
}

function renderPortfolio() {
  const snap = getPortfolioSnapshot(state);
  const totCost = snap.positions.reduce((a, p) => a + p.totalCostBasis, 0);
  const totPnl = snap.stockValue - totCost;
  const totPct = totCost > 0 ? (totPnl / totCost) * 100 : 0;

  document.getElementById('portfolio-totals').innerHTML = `
    Tổng GT Cổ phiếu: <strong>${formatVND(snap.stockValue)}</strong> ·
    Lãi/Lỗ tạm tính: <strong class="${totPnl >= 0 ? 'vn-up' : 'vn-down'}">${totPnl >= 0 ? '+' : ''}${formatVND(totPnl)} (${totPct >= 0 ? '+' : ''}${totPct.toFixed(2)}%)</strong>
  `;

  const tbody = document.getElementById('tbody-portfolio');
  if (snap.positions.length === 0) {
    tbody.innerHTML = `<tr><td colspan="10" class="muted" style="text-align:center;padding:24px;">Danh mục đang nắm giữ 100% tiền mặt (${formatVND(state.cash)}).</td></tr>`;
    return;
  }

  tbody.innerHTML = snap.positions.sort((a, b) => b.mktVal - a.mktVal).map((p) => `
    <tr class="row-click">
      <td><strong style="color:var(--chart-1);cursor:pointer;" data-port-sym="${p.sym}">${p.sym}</strong></td>
      <td class="text-right"><strong>${p.totalQty.toLocaleString('vi-VN')}</strong></td>
      <td class="text-right ${p.availQty > 0 ? 'vn-up' : 'muted'}"><strong>${p.availQty.toLocaleString('vi-VN')}</strong></td>
      <td class="text-right muted">${p.pendingQty.toLocaleString('vi-VN')}</td>
      <td class="text-right">${formatPrice(p.avgCost)}</td>
      <td class="text-right"><strong>${formatPrice(p.price)}</strong></td>
      <td class="text-right"><strong>${formatVND(p.mktVal)}</strong></td>
      <td class="text-right ${p.pnl >= 0 ? 'vn-up' : 'vn-down'}"><strong>${p.pnl >= 0 ? '+' : ''}${formatVND(p.pnl)} (${p.pnlPct >= 0 ? '+' : ''}${p.pnlPct.toFixed(2)}%)</strong></td>
      <td class="text-right muted">${formatPrice(p.stopPrice)}</td>
      <td class="text-right">
        ${p.availQty >= 100
          ? `<button class="btn btn-danger" style="padding:3px 9px;" data-quick-sell="${p.sym}">Bán hết</button>`
          : '<span class="muted">Chờ T+2.5</span>'}
      </td>
    </tr>
  `).join('');

  document.querySelectorAll('[data-port-sym]').forEach((el) => {
    el.addEventListener('click', () => {
      selectedSym = el.dataset.portSym;
      switchTab('market');
      renderMarketTable();
      renderStockChart();
      renderManualTicket();
    });
  });

  document.querySelectorAll('[data-quick-sell]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const sym = btn.dataset.quickSell;
      const sum = getHoldingSummary(state, sym);
      if (!sum || sum.availQty < 100) return;
      const res = executeSell(state, sym, sum.availQty, 'TAY', 'Chốt vị thế thủ công từ Danh mục');
      if (res.ok) {
        const updatedLog = updateCurrentDayLogAfterManual(state);
        renderAll();
        await persistIncremental([res.trade], [updatedLog]);
      }
    });
  });
}

function renderTrades() {
  const sideFilter = document.getElementById('filter-trade-side').value;
  const symFilter = document.getElementById('filter-trade-sym').value.trim().toUpperCase();

  const filtered = [...state.trades].reverse().filter((t) => {
    if (sideFilter !== 'ALL' && t.side !== sideFilter) return false;
    if (symFilter && !t.sym.includes(symFilter)) return false;
    return true;
  });

  const totalFeeTax = state.trades.reduce((a, t) => a + t.fee + t.tax, 0);
  const totalRealized = state.trades.reduce((a, t) => a + (t.realizedPnL || 0), 0);
  const buyCnt = state.trades.filter((t) => t.side === 'BUY').length;
  const sellCnt = state.trades.filter((t) => t.side === 'SELL').length;

  document.getElementById('trade-summary-strip').innerHTML = `
    <span>Tổng lệnh: <strong>${state.trades.length}</strong> (${buyCnt} Mua · ${sellCnt} Bán)</span>
    <span>Lãi/Lỗ CP đã chốt: <strong class="${totalRealized >= 0 ? 'vn-up' : 'vn-down'}">${totalRealized >= 0 ? '+' : ''}${formatVND(totalRealized)}</strong></span>
    <span>Lãi tiền mặt nhàn rỗi (${state.config.cashYieldPct}%/năm): <strong class="vn-up">+${formatVND(state.totalCashYield || 0)}</strong></span>
    <span>Tổng Phí &amp; Thuế: <strong>${formatVND(totalFeeTax)}</strong></span>
  `;

  const tbody = document.getElementById('tbody-trades');
  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="10" class="muted" style="text-align:center;padding:24px;">Chưa có lệnh giao dịch nào phù hợp bộ lọc.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map((t) => `
    <tr>
      <td class="muted">${t.seqId}</td>
      <td style="white-space:nowrap;">${t.dateStr} <span class="muted">(N${t.day})</span></td>
      <td><strong style="color:var(--chart-1);cursor:pointer;" data-trade-sym="${t.sym}">${t.sym}</strong></td>
      <td style="white-space:nowrap;">
        <span class="badge ${t.side === 'BUY' ? 'badge-up' : 'badge-down'}">${t.side === 'BUY' ? 'MUA' : 'BÁN'}</span>
        <span class="muted" style="margin-left:4px;">${t.source}</span>
      </td>
      <td class="text-right">${t.qty.toLocaleString('vi-VN')}</td>
      <td class="text-right"><strong>${formatPrice(t.price)}</strong></td>
      <td class="text-right">${formatVND(t.gross)}</td>
      <td class="text-right muted">${formatVND(t.fee + t.tax)}</td>
      <td class="text-right ${t.realizedPnL === null ? 'muted' : t.realizedPnL >= 0 ? 'vn-up' : 'vn-down'}" style="white-space:nowrap;">
        <strong>${t.realizedPnL === null ? '--' : `${t.realizedPnL >= 0 ? '+' : ''}${formatVND(t.realizedPnL)} (${t.realizedPct >= 0 ? '+' : ''}${t.realizedPct.toFixed(1)}%)`}</strong>
      </td>
      <td class="muted" style="max-width:340px;">${t.reason}</td>
    </tr>
  `).join('');

  document.querySelectorAll('[data-trade-sym]').forEach((el) => {
    el.addEventListener('click', () => {
      selectedSym = el.dataset.tradeSym;
      switchTab('market');
      renderMarketTable();
      renderStockChart();
      renderManualTicket();
    });
  });
}

function renderDailyJournal() {
  const tbody = document.getElementById('tbody-daily');
  const rows = [...state.dailyLog].reverse();
  tbody.innerHTML = rows.map((r) => `
    <tr>
      <td style="white-space:nowrap;"><strong>Ngày ${r.day}</strong> <span class="muted">· ${r.dateStr}</span></td>
      <td class="text-right" style="white-space:nowrap;">
        ${r.vnIndex.toFixed(1)} <span class="${r.vnChgPct >= 0 ? 'vn-up' : 'vn-down'}">(${r.vnChgPct >= 0 ? '+' : ''}${r.vnChgPct.toFixed(2)}%)</span>
      </td>
      <td class="text-right">${formatShortVND(r.cash)}</td>
      <td class="text-right">${formatShortVND(r.stockValue)}</td>
      <td class="text-right">${r.exposurePct.toFixed(1)}%</td>
      <td class="text-right"><strong>${formatVND(r.nav)}</strong></td>
      <td class="text-right ${r.dailyPnL > 0 ? 'vn-up' : r.dailyPnL < 0 ? 'vn-down' : 'muted'}">
        <strong>${r.dailyPnL >= 0 ? '+' : ''}${formatVND(r.dailyPnL)}</strong>
      </td>
      <td class="text-right ${r.dailyPct > 0 ? 'vn-up' : r.dailyPct < 0 ? 'vn-down' : 'muted'}">
        <strong>${r.dailyPct >= 0 ? '+' : ''}${r.dailyPct.toFixed(2)}%</strong>
      </td>
      <td class="text-right ${r.cumPnL > 0 ? 'vn-up' : r.cumPnL < 0 ? 'vn-down' : 'muted'}">
        <strong>${r.cumPnL >= 0 ? '+' : ''}${formatShortVND(r.cumPnL)} (${r.cumPct >= 0 ? '+' : ''}${r.cumPct.toFixed(2)}%)</strong>
      </td>
      <td class="text-right ${r.drawdownPct < -5 ? 'vn-down' : 'muted'}">${r.drawdownPct.toFixed(2)}%</td>
      <td class="text-right">${r.tradesCount}</td>
    </tr>
  `).join('');
}

// =========================================================================
// INTERACTIVE CANVAS CHARTS
// =========================================================================
function prepCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return null;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w: rect.width, h: rect.height };
}

function drawEquityChart() {
  const canvas = document.getElementById('canvas-equity');
  const setup = prepCanvas(canvas);
  if (!setup) return;
  const { ctx, w, h } = setup;
  const C = getThemeColors();
  ctx.clearRect(0, 0, w, h);

  const logs = state.dailyLog;
  if (logs.length === 0) return;

  const pad = { l: 66, r: 16, t: 16, b: 28 };
  const cw = w - pad.l - pad.r;
  const ch = h - pad.t - pad.b;

  const initCap = state.config.initialCapital;
  const vn0 = logs[0].vnIndex;
  const navPts = logs.map((d) => d.nav);
  const vnPts = logs.map((d) => initCap * (d.vnIndex / vn0));

  let minV = Math.min(...navPts, ...vnPts, initCap * 0.985);
  let maxV = Math.max(...navPts, ...vnPts, initCap * 1.015);
  const span = (maxV - minV) || initCap * 0.02;
  minV -= span * 0.08;
  maxV += span * 0.08;

  const xOf = (i) => (logs.length === 1 ? pad.l + cw / 2 : pad.l + (i / (logs.length - 1)) * cw);
  const yOf = (v) => pad.t + (1 - (v - minV) / (maxV - minV)) * ch;

  ctx.font = '12px sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= 4; i++) {
    const v = minV + (i / 4) * (maxV - minV);
    const y = yOf(v);
    ctx.strokeStyle = C.border;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(w - pad.r, y);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = C.muted;
    ctx.fillText(formatShortVND(v), pad.l - 8, y);
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = C.muted;
  const xSteps = Math.min(logs.length, 5);
  for (let k = 0; k < xSteps; k++) {
    const idx = xSteps === 1 ? 0 : Math.round((k / (xSteps - 1)) * (logs.length - 1));
    ctx.fillText(logs[idx].dateStr.slice(0, 5), xOf(idx), h - 20);
  }

  ctx.strokeStyle = C.muted;
  ctx.lineWidth = 1.6;
  ctx.setLineDash([5, 3]);
  ctx.beginPath();
  vnPts.forEach((v, i) => (i === 0 ? ctx.moveTo(xOf(i), yOf(v)) : ctx.lineTo(xOf(i), yOf(v))));
  ctx.stroke();
  ctx.setLineDash([]);

  if (logs.length > 1) {
    const grad = ctx.createLinearGradient(0, pad.t, 0, pad.t + ch);
    grad.addColorStop(0, C.c1 + '38');
    grad.addColorStop(1, C.c1 + '00');
    ctx.fillStyle = grad;
    ctx.beginPath();
    navPts.forEach((v, i) => (i === 0 ? ctx.moveTo(xOf(i), yOf(v)) : ctx.lineTo(xOf(i), yOf(v))));
    ctx.lineTo(xOf(logs.length - 1), pad.t + ch);
    ctx.lineTo(xOf(0), pad.t + ch);
    ctx.closePath();
    ctx.fill();
  }

  ctx.strokeStyle = C.c1;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  navPts.forEach((v, i) => (i === 0 ? ctx.moveTo(xOf(i), yOf(v)) : ctx.lineTo(xOf(i), yOf(v))));
  ctx.stroke();

  if (logs.length === 1) {
    ctx.fillStyle = C.c1;
    ctx.beginPath();
    ctx.arc(xOf(0), yOf(navPts[0]), 4, 0, Math.PI * 2);
    ctx.fill();
  }

  if (equityHoverIdx >= 0 && equityHoverIdx < logs.length) {
    const x = xOf(equityHoverIdx);
    const y = yOf(navPts[equityHoverIdx]);
    ctx.strokeStyle = C.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, pad.t);
    ctx.lineTo(x, pad.t + ch);
    ctx.stroke();
    ctx.fillStyle = C.c1;
    ctx.beginPath();
    ctx.arc(x, y, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function renderStockChart() {
  const st = state.stocks[selectedSym];
  const L = st.ind.latest;
  const cCls = getVnColorClass(L.price, L.ref, L.ceil, L.floor);

  document.getElementById('chart-title').textContent = `${selectedSym} · ${st.meta.name} (${st.meta.sector})`;
  const pEl = document.getElementById('chart-price');
  pEl.textContent = formatVND(L.price);
  pEl.className = `tabular-nums ${cCls}`;
  const chgEl = document.getElementById('chart-chg');
  chgEl.textContent = `${L.chgPct >= 0 ? '+' : ''}${L.chgPct.toFixed(2)}%`;
  chgEl.className = `tabular-nums ${cCls}`;

  const scEl = document.getElementById('chart-score-badge');
  scEl.textContent = `Quant: ${st.score}/100 · ${st.signal}`;
  scEl.className = `badge ${st.score >= 74 ? 'vn-up' : st.score <= 35 ? 'vn-down' : ''}`;

  document.getElementById('chart-ref-band').innerHTML = `TC: <span class="vn-ref">${formatPrice(L.ref)}</span> · Trần: <span class="vn-ceil">${formatPrice(L.ceil)}</span> · Sàn: <span class="vn-floor">${formatPrice(L.floor)}</span>`;
  document.getElementById('ind-ma20').textContent = `MA20: ${formatPrice(L.ma20)}`;
  document.getElementById('ind-ma50').textContent = `MA50: ${formatPrice(L.ma50)}`;
  document.getElementById('ind-rsi').textContent = `RSI(14): ${L.rsi.toFixed(1)}`;
  document.getElementById('ind-macd').textContent = `MACD Hist: ${L.macdHist >= 0 ? '+' : ''}${L.macdHist.toFixed(0)}`;
  document.getElementById('ind-vol').textContent = `Vol/TB20: ${L.volRatio.toFixed(2)}x`;
  document.getElementById('ind-atr').textContent = `ATR(14): ${formatPrice(L.atr)}`;

  drawStockCanvas();
}

function drawStockCanvas() {
  const canvas = document.getElementById('canvas-stock');
  const setup = prepCanvas(canvas);
  if (!setup) return;
  const { ctx, w, h } = setup;
  const C = getThemeColors();
  ctx.clearRect(0, 0, w, h);

  const st = state.stocks[selectedSym];
  const viewCount = Math.min(65, st.bars.length, st.ind.ma20.length);
  const bars = st.bars.slice(-viewCount);
  const ma20 = st.ind.ma20.slice(-viewCount);
  const ma50 = st.ind.ma50.slice(-viewCount);
  const bbU = st.ind.bb.upper.slice(-viewCount);
  const bbL = st.ind.bb.lower.slice(-viewCount);
  const rsi = st.ind.rsi14.slice(-viewCount);

  const pad = { l: 58, r: 12, t: 12, b: 22 };
  const cw = w - pad.l - pad.r;
  const priceH = (h - pad.t - pad.b) * 0.64;
  const volTop = pad.t + priceH + 8;
  const volH = (h - pad.t - pad.b) * 0.14;
  const rsiTop = volTop + volH + 10;
  const rsiH = Math.max(36, h - pad.b - rsiTop);

  let minP = Infinity;
  let maxP = -Infinity;
  let maxVol = 1;
  for (let i = 0; i < bars.length; i++) {
    minP = Math.min(minP, bars[i].low, bbL[i] || bars[i].low);
    maxP = Math.max(maxP, bars[i].high, bbU[i] || bars[i].high);
    if (bars[i].volume > maxVol) maxVol = bars[i].volume;
  }
  const pSpan = (maxP - minP) || 1000;
  minP -= pSpan * 0.05;
  maxP += pSpan * 0.05;

  const stepX = cw / viewCount;
  const xOf = (i) => pad.l + (i + 0.5) * stepX;
  const yPrice = (p) => pad.t + (1 - (p - minP) / (maxP - minP)) * priceH;

  ctx.font = '12px sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let k = 0; k <= 3; k++) {
    const v = minP + (k / 3) * (maxP - minP);
    const y = yPrice(v);
    ctx.strokeStyle = C.border;
    ctx.globalAlpha = 0.4;
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(w - pad.r, y);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = C.muted;
    ctx.fillText(formatPrice(v), pad.l - 6, y);
  }

  ctx.fillStyle = C.c2 + '16';
  ctx.beginPath();
  let started = false;
  for (let i = 0; i < viewCount; i++) {
    if (bbU[i] === null) continue;
    if (!started) { ctx.moveTo(xOf(i), yPrice(bbU[i])); started = true; }
    else ctx.lineTo(xOf(i), yPrice(bbU[i]));
  }
  for (let i = viewCount - 1; i >= 0; i--) {
    if (bbL[i] === null) continue;
    ctx.lineTo(xOf(i), yPrice(bbL[i]));
  }
  ctx.closePath();
  ctx.fill();

  const candleW = Math.max(2, stepX * 0.62);
  for (let i = 0; i < viewCount; i++) {
    const b = bars[i];
    const x = xOf(i);
    const col = b.close >= b.open ? C.up : C.down;

    ctx.strokeStyle = col;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x, yPrice(b.high));
    ctx.lineTo(x, yPrice(b.low));
    ctx.stroke();

    const yO = yPrice(b.open);
    const yC = yPrice(b.close);
    ctx.fillStyle = col;
    ctx.fillRect(x - candleW / 2, Math.min(yO, yC), candleW, Math.max(1.5, Math.abs(yC - yO)));

    const vh = (b.volume / maxVol) * volH;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(x - candleW / 2, volTop + volH - vh, candleW, vh);
    ctx.globalAlpha = 1;
  }

  const drawLine = (arr, color, lw) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.beginPath();
    let on = false;
    for (let i = 0; i < viewCount; i++) {
      if (arr[i] === null) continue;
      const x = xOf(i);
      const y = yPrice(arr[i]);
      if (!on) { ctx.moveTo(x, y); on = true; } else ctx.lineTo(x, y);
    }
    ctx.stroke();
  };
  drawLine(ma20, C.c1, 1.6);
  drawLine(ma50, C.c3, 1.6);

  const dateToIdx = {};
  bars.forEach((b, i) => { dateToIdx[b.dateStr] = i; });
  for (const t of state.trades) {
    if (t.sym !== selectedSym) continue;
    const idx = dateToIdx[t.dateStr];
    if (idx === undefined) continue;
    const x = xOf(idx);
    const b = bars[idx];
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    if (t.side === 'BUY') {
      ctx.fillStyle = C.up;
      ctx.fillText('▲', x, Math.min(pad.t + priceH - 4, yPrice(b.low) + 12));
    } else {
      ctx.fillStyle = C.down;
      ctx.fillText('▼', x, Math.max(pad.t + 10, yPrice(b.high) - 10));
    }
  }

  const yRsi = (v) => rsiTop + (1 - v / 100) * rsiH;
  ctx.strokeStyle = C.border;
  ctx.globalAlpha = 0.45;
  ctx.beginPath();
  ctx.moveTo(pad.l, yRsi(70)); ctx.lineTo(w - pad.r, yRsi(70));
  ctx.moveTo(pad.l, yRsi(30)); ctx.lineTo(w - pad.r, yRsi(30));
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = C.muted;
  ctx.font = '12px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('RSI', pad.l - 6, rsiTop + rsiH / 2);

  ctx.strokeStyle = C.c2;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  let rOn = false;
  for (let i = 0; i < viewCount; i++) {
    if (rsi[i] === null) continue;
    const x = xOf(i);
    const y = yRsi(rsi[i]);
    if (!rOn) { ctx.moveTo(x, y); rOn = true; } else ctx.lineTo(x, y);
  }
  ctx.stroke();

  if (stockHoverIdx >= 0 && stockHoverIdx < viewCount) {
    const x = xOf(stockHoverIdx);
    ctx.strokeStyle = C.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, pad.t);
    ctx.lineTo(x, h - pad.b);
    ctx.stroke();
  }
}

function drawDailyPnLChart() {
  const canvas = document.getElementById('canvas-daily-pnl');
  const setup = prepCanvas(canvas);
  if (!setup) return;
  const { ctx, w, h } = setup;
  const C = getThemeColors();
  ctx.clearRect(0, 0, w, h);

  const logs = state.dailyLog.slice(1);
  if (logs.length === 0) {
    ctx.fillStyle = C.muted;
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Biểu đồ Lời/Lỗ qua từng ngày sẽ tự động cập nhật sau mỗi phiên giao dịch HOSE', w / 2, h / 2);
    return;
  }

  const pad = { l: 66, r: 16, t: 14, b: 24 };
  const cw = w - pad.l - pad.r;
  const ch = h - pad.t - pad.b;

  const maxAbs = Math.max(...logs.map((r) => Math.abs(r.dailyPnL)), 1000000);
  const yZero = pad.t + ch / 2;
  const scaleY = (ch / 2) * 0.88 / maxAbs;

  ctx.strokeStyle = C.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad.l, yZero);
  ctx.lineTo(w - pad.r, yZero);
  ctx.stroke();

  ctx.font = '12px sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = C.muted;
  ctx.fillText('+' + formatShortVND(maxAbs), pad.l - 8, pad.t + 8);
  ctx.fillText('0', pad.l - 8, yZero);
  ctx.fillText('-' + formatShortVND(maxAbs), pad.l - 8, pad.t + ch - 8);

  const stepX = cw / logs.length;
  const barW = Math.max(2, Math.min(24, stepX * 0.68));
  logs.forEach((r, i) => {
    const x = pad.l + (i + 0.5) * stepX;
    const bh = Math.abs(r.dailyPnL) * scaleY;
    const y = r.dailyPnL >= 0 ? yZero - bh : yZero;
    ctx.fillStyle = r.dailyPnL >= 0 ? C.up : C.down;
    ctx.globalAlpha = dailyHoverIdx === i ? 1 : 0.85;
    ctx.fillRect(x - barW / 2, y, barW, Math.max(1.5, bh));
  });
  ctx.globalAlpha = 1;
}

// =========================================================================
// ACTIONS & CONTROLS
// =========================================================================
function switchTab(tabName) {
  activeTab = tabName;
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.setAttribute('data-active', btn.dataset.tab === tabName ? 'true' : 'false');
  });
  ['overview', 'market', 'portfolio', 'trades', 'daily', 'strategy'].forEach((t) => {
    document.getElementById('panel-' + t).classList.toggle('hidden', t !== tabName);
  });
  requestAnimationFrame(() => {
    if (tabName === 'overview') drawEquityChart();
    if (tabName === 'market') drawStockCanvas();
    if (tabName === 'daily') drawDailyPnLChart();
  });
}

function stopAutoPlay() {
  if (playTimer) {
    clearInterval(playTimer);
    playTimer = null;
  }
  const btn = document.getElementById('btn-play');
  if (btn) btn.textContent = '▶ Chạy Tự Động';
}

async function runBacktestSteps(n) {
  const batchTrades = [];
  const batchLogs = [];
  let hitEnd = false;
  for (let i = 0; i < n; i++) {
    const res = stepOneBacktestDay(state);
    if (!res.ok) {
      stopAutoPlay();
      hitEnd = true;
      break;
    }
    batchTrades.push(...res.newTrades);
    if (res.newDailyLog) batchLogs.push(res.newDailyLog);
  }
  renderAll();
  if (batchLogs.length > 0) {
    await persistIncremental(batchTrades, batchLogs);
  }
  if (hitEnd && batchLogs.length === 0) {
    const vn = state.vnIndex[state.vnIndex.length - 1];
    state.latestCommentary = `Đã chạy hết kỳ lịch sử thật HOSE đến phiên mới nhất (${vn.dateStr}). Anh có thể đổi chiến lược Bot để so sánh hoặc chuyển về chế độ ● LIVE Paper Trade Hằng Ngày!`;
    renderOverview();
  }
}

function toggleAutoPlay() {
  if (playTimer) {
    stopAutoPlay();
  } else {
    const ms = parseInt(document.getElementById('sel-speed').value, 10) || 550;
    document.getElementById('btn-play').textContent = '⏸ Tạm dừng';
    playTimer = setInterval(() => {
      if (!syncBusy) runBacktestSteps(1);
    }, ms);
  }
}

function downloadCSV(filename, headers, rows) {
  const bom = '\uFEFF';
  const csv = bom + [headers.join(','), ...rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function readConfigInputs() {
  state.config.initialCapital = Math.max(10000000, parseInt(document.getElementById('cfg-capital').value, 10) || 500000000);
  state.config.stopLossPct = Math.max(2, parseFloat(document.getElementById('cfg-sl').value) || 7);
  state.config.takeProfitPct = Math.max(5, parseFloat(document.getElementById('cfg-tp').value) || 18);
  state.config.trailingStopPct = Math.max(2, parseFloat(document.getElementById('cfg-trail').value) || 5.5);
  state.config.maxStockWeightPct = Math.max(10, Math.min(50, parseFloat(document.getElementById('cfg-max-weight').value) || 22));
  state.config.maxPositions = Math.max(1, Math.min(10, parseInt(document.getElementById('cfg-max-pos').value, 10) || 5));
  state.config.feeRate = Math.max(0, (parseFloat(document.getElementById('cfg-fee').value) || 0.15) / 100);
  const cy = parseFloat(document.getElementById('cfg-cash-yield').value);
  state.config.cashYieldPct = Number.isFinite(cy) ? Math.max(0, Math.min(15, cy)) : 4.0;
  state.config.regimeFilter = document.getElementById('cfg-regime-filter').checked;
}

function bindEvents() {
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
  document.querySelectorAll('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.goto));
  });

  document.getElementById('btn-theme').addEventListener('click', () => {
    document.documentElement.classList.toggle('light');
    drawEquityChart();
    drawStockCanvas();
    drawDailyPnLChart();
  });

  document.getElementById('btn-google-signin').addEventListener('click', () => handleSignInAndOptionallySave(false));
  document.getElementById('btn-save-cloud').addEventListener('click', async () => {
    if (!auth.currentUser) {
      await handleSignInAndOptionallySave(true);
    } else {
      await persistFullState();
    }
  });
  document.getElementById('btn-signout').addEventListener('click', async () => {
    stopAutoPlay();
    await signOutUser();
  });

  // Live Paper Trade Controls
  document.getElementById('btn-refresh-live').addEventListener('click', () => refreshLiveNow(true));
  document.getElementById('btn-settle-today').addEventListener('click', async () => {
    if (!isLiveDailyMode(state.config.scenario)) return;
    const btn = document.getElementById('btn-settle-today');
    btn.disabled = true;
    btn.textContent = 'Đang chạy Bot...';
    try {
      const freshDs = await fetchRealHistoryDataset(getHistoryFetchDays('live_daily'), true);
      const res = runLiveDailyCatchUp(state, freshDs, true);
      updateLiveMetaPills();
      renderAll();
      if (res.processedDays > 0) {
        if (auth.currentUser) await persistIncremental(res.newTrades, res.newLogs);
      } else {
        const vn = state.vnIndex[state.vnIndex.length - 1];
        state.latestCommentary = `Phiên ${vn.dateStr} đã được Bot chốt sổ xong! Sang ngày giao dịch kế tiếp, khi sàn đóng cửa (sau 14:50) hệ thống sẽ tự động chạy tiếp phiên mới.`;
        renderOverview();
      }
    } catch (err) {
      console.error(err);
    } finally {
      btn.disabled = false;
      btn.textContent = '⚡ Chốt phiên & Chạy Bot hôm nay';
    }
  });

  // Real Backtest Controls
  document.getElementById('btn-step-1').addEventListener('click', () => runBacktestSteps(1));
  document.getElementById('btn-step-5').addEventListener('click', () => runBacktestSteps(5));
  document.getElementById('btn-step-20').addEventListener('click', () => runBacktestSteps(20));
  document.getElementById('btn-run-all').addEventListener('click', async () => {
    stopAutoPlay();
    const remaining = state.customCsvMode
      ? Math.max(1, (state.customCsvSeries?.dates.length || 120) - state.customCsvCursor)
      : Math.max(1, state.realTotalDays - state.dayIndex);
    await runBacktestSteps(remaining);
  });
  document.getElementById('btn-play').addEventListener('click', toggleAutoPlay);
  document.getElementById('btn-reset').addEventListener('click', async () => {
    await initializeForCurrentScenario();
    if (auth.currentUser) await persistFullState();
  });

  document.getElementById('sel-speed').addEventListener('change', () => {
    if (playTimer) { stopAutoPlay(); toggleAutoPlay(); }
  });
  document.getElementById('chk-auto-bot').addEventListener('change', async (e) => {
    state.config.autoBot = e.target.checked;
    if (auth.currentUser) await persistIncremental([], []);
  });
  document.getElementById('sel-strategy-quick').addEventListener('change', async (e) => {
    state.config.strategy = e.target.value;
    scoreAllStocks(state);
    renderAll();
    if (auth.currentUser) await persistIncremental([], []);
  });
  document.getElementById('sel-scenario').addEventListener('change', async (e) => {
    state.config.scenario = e.target.value;
    await initializeForCurrentScenario();
    if (auth.currentUser) await persistFullState();
  });

  document.getElementById('filter-sector').addEventListener('change', renderMarketTable);
  document.getElementById('filter-trade-side').addEventListener('change', renderTrades);
  document.getElementById('filter-trade-sym').addEventListener('input', renderTrades);

  document.getElementById('btn-side-buy').addEventListener('click', () => { manualSide = 'BUY'; renderManualTicket(); });
  document.getElementById('btn-side-sell').addEventListener('click', () => { manualSide = 'SELL'; renderManualTicket(); });
  document.getElementById('manual-qty').addEventListener('input', renderManualTicket);
  document.querySelectorAll('.manual-pct-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pct = parseFloat(btn.dataset.pct);
      const price = state.stocks[selectedSym].ind.latest.price;
      let maxQty = 0;
      if (manualSide === 'BUY') {
        maxQty = Math.floor((state.cash * pct) / (price * (1 + state.config.feeRate)) / 100) * 100;
      } else {
        const sum = getHoldingSummary(state, selectedSym);
        maxQty = sum ? Math.floor((sum.availQty * pct) / 100) * 100 : 0;
      }
      document.getElementById('manual-qty').value = Math.max(100, maxQty);
      renderManualTicket();
    });
  });

  document.getElementById('btn-submit-manual').addEventListener('click', async () => {
    const qty = parseInt(document.getElementById('manual-qty').value, 10) || 0;
    const msgEl = document.getElementById('manual-msg');
    const res = manualSide === 'BUY'
      ? executeBuy(state, selectedSym, qty, 'TAY', 'Đặt lệnh mua thủ công theo giá HOSE')
      : executeSell(state, selectedSym, qty, 'TAY', 'Đặt lệnh bán thủ công theo giá HOSE');
    msgEl.textContent = res.msg;
    msgEl.className = res.ok ? 'vn-up' : 'vn-down';
    if (res.ok) {
      const updatedLog = updateCurrentDayLogAfterManual(state);
      renderAll();
      await persistIncremental([res.trade], [updatedLog]);
    }
  });

  document.querySelectorAll('.cap-preset').forEach((btn) => {
    btn.addEventListener('click', () => { document.getElementById('cfg-capital').value = btn.dataset.val; });
  });

  document.getElementById('btn-apply-cfg').addEventListener('click', async () => {
    readConfigInputs();
    await initializeForCurrentScenario();
    document.getElementById('cfg-status').textContent = `Đã áp dụng cấu hình mới với vốn ${formatVND(state.config.initialCapital)}!`;
    if (auth.currentUser) await persistFullState();
  });

  document.getElementById('btn-fast-backtest').addEventListener('click', async () => {
    readConfigInputs();
    state.config.autoBot = true;
    state.config.scenario = 'real_480';
    document.getElementById('chk-auto-bot').checked = true;
    document.getElementById('sel-scenario').value = 'real_480';
    await initializeForCurrentScenario();
    for (let i = 0; i < state.realTotalDays; i++) {
      if (!stepOneBacktestDay(state).ok) break;
    }
    renderAll();
    const last = state.dailyLog[state.dailyLog.length - 1];
    const yieldText = state.totalCashYield > 0 ? ` · Đã cộng lãi tiền nhàn rỗi +${formatVND(state.totalCashYield)}` : '';
    document.getElementById('cfg-status').textContent = `Hoàn tất Backtest 2 Năm Thật HOSE ${state.dayIndex} phiên (${state.dailyLog[0].dateStr} → ${last.dateStr}): NAV cuối ${formatVND(last.nav)} (${last.cumPct >= 0 ? '+' : ''}${last.cumPct.toFixed(2)}%)${yieldText}.`;
    switchTab('overview');
    if (auth.currentUser) await persistFullState();
  });

  document.getElementById('btn-export-trades').addEventListener('click', () => {
    downloadCSV(
      'vnquant_lich_su_lenh.csv',
      ['STT', 'Phien', 'Ngay', 'MaCP', 'Lenh', 'Nguon', 'KhoiLuong', 'GiaKhop', 'GiaTri', 'Phi', 'Thue', 'LaiLoThucHien', 'LaiLoPct', 'LyDo'],
      state.trades.map((t) => [t.seqId, t.day, t.dateStr, t.sym, t.side, t.source, t.qty, t.price, t.gross, t.fee, t.tax, t.realizedPnL ?? '', t.realizedPct !== null ? t.realizedPct.toFixed(2) : '', t.reason])
    );
  });

  document.getElementById('btn-export-daily').addEventListener('click', () => {
    downloadCSV(
      'vnquant_nhat_ky_loi_lo_tung_ngay.csv',
      ['Phien', 'Ngay', 'VNIndex', 'VNIndexChgPct', 'TienMat', 'GiaTriCP', 'TyTrongCP', 'TongNAV', 'LoiLoNgayVND', 'LoiLoNgayPct', 'LuyKeVND', 'LuyKePct', 'DrawdownPct', 'SoLenh'],
      state.dailyLog.map((r) => [r.day, r.dateStr, r.vnIndex, r.vnChgPct.toFixed(2), r.cash, r.stockValue, r.exposurePct.toFixed(1), r.nav, r.dailyPnL, r.dailyPct.toFixed(2), r.cumPnL, r.cumPct.toFixed(2), r.drawdownPct.toFixed(2), r.tradesCount])
    );
  });

  document.getElementById('btn-download-sample-csv').addEventListener('click', () => {
    const rows = [];
    for (const sym of ['FPT', 'VCB', 'HPG', 'SSI', 'MWG']) {
      for (const b of state.stocks[sym].bars.slice(-25)) {
        rows.push([b.dateStr, sym, b.open, b.high, b.low, b.close, b.volume]);
      }
    }
    downloadCSV('vnquant_du_lieu_mau.csv', ['Date', 'Symbol', 'Open', 'High', 'Low', 'Close', 'Volume'], rows);
  });

  document.getElementById('input-csv').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const stEl = document.getElementById('csv-status');
      try {
        const parsed = parseUploadedCSV(ev.target.result);
        stopAutoPlay();
        stopLivePolling();
        const ds = await fetchRealHistoryDataset(60);
        initRealBacktest(state, ds);
        state.customCsvMode = true;
        state.customCsvSeries = parsed;
        state.customCsvCursor = 0;
        updateToolbarModeVisibility();
        setSourceBadge(`Dữ liệu CSV tải lên (${parsed.dates.length} phiên)`, 'up');
        renderAll();
        stEl.className = 'vn-up';
        stEl.textContent = `Đã nạp ${parsed.dates.length} phiên từ file CSV!`;
      } catch (err) {
        stEl.className = 'vn-down';
        stEl.textContent = `Lỗi đọc CSV: ${err.message}`;
      }
    };
    reader.readAsText(file);
  });

  // Canvas tooltips
  const eqCanvas = document.getElementById('canvas-equity');
  const eqTip = document.getElementById('equity-tooltip');
  eqCanvas.addEventListener('mousemove', (e) => {
    const logs = state.dailyLog;
    if (logs.length < 2) return;
    const rect = eqCanvas.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left - 66) / (rect.width - 82)));
    equityHoverIdx = Math.round(ratio * (logs.length - 1));
    const r = logs[equityHoverIdx];
    eqTip.classList.remove('hidden');
    eqTip.innerHTML = `<strong>Ngày ${r.day} (${r.dateStr})</strong><br/>NAV: <strong>${formatVND(r.nav)}</strong> (${r.cumPct >= 0 ? '+' : ''}${r.cumPct.toFixed(2)}%)<br/>Ngày: <span class="${r.dailyPnL >= 0 ? 'vn-up' : 'vn-down'}">${r.dailyPnL >= 0 ? '+' : ''}${formatVND(r.dailyPnL)}</span> · VN-Index: ${r.vnIndex.toFixed(1)}`;
    drawEquityChart();
  });
  eqCanvas.addEventListener('mouseleave', () => {
    equityHoverIdx = -1; eqTip.classList.add('hidden'); drawEquityChart();
  });

  const stCanvas = document.getElementById('canvas-stock');
  const stTip = document.getElementById('stock-tooltip');
  stCanvas.addEventListener('mousemove', (e) => {
    const st = state.stocks[selectedSym];
    if (!st || !st.bars.length || !st.ind) return;
    const viewCount = Math.min(65, st.bars.length, st.ind.ma20.length);
    if (viewCount < 1) return;
    const bars = st.bars.slice(-viewCount);
    const rsiArr = st.ind.rsi14.slice(-viewCount);
    const rect = stCanvas.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left - 58) / (rect.width - 70)));
    stockHoverIdx = Math.min(viewCount - 1, Math.floor(ratio * viewCount));
    const b = bars[stockHoverIdx];
    const rsiVal = rsiArr[stockHoverIdx];
    stTip.classList.remove('hidden');
    stTip.innerHTML = `<strong>${selectedSym} · ${b.dateStr}</strong><br/>O: ${formatPrice(b.open)} · H: ${formatPrice(b.high)} · L: ${formatPrice(b.low)} · C: <strong>${formatPrice(b.close)}</strong><br/>KL: ${(b.volume / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 0 })}k · RSI: ${rsiVal ? rsiVal.toFixed(1) : '--'}`;
    drawStockCanvas();
  });
  stCanvas.addEventListener('mouseleave', () => {
    stockHoverIdx = -1; stTip.classList.add('hidden'); drawStockCanvas();
  });

  const dpCanvas = document.getElementById('canvas-daily-pnl');
  const dpTip = document.getElementById('daily-tooltip');
  dpCanvas.addEventListener('mousemove', (e) => {
    const logs = state.dailyLog.slice(1);
    if (logs.length === 0) return;
    const rect = dpCanvas.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left - 66) / (rect.width - 82)));
    dailyHoverIdx = Math.min(logs.length - 1, Math.floor(ratio * logs.length));
    const r = logs[dailyHoverIdx];
    dpTip.classList.remove('hidden');
    dpTip.innerHTML = `<strong>Ngày ${r.day} (${r.dateStr})</strong>: <strong class="${r.dailyPnL >= 0 ? 'vn-up' : 'vn-down'}">${r.dailyPnL >= 0 ? '+' : ''}${formatVND(r.dailyPnL)} (${r.dailyPct >= 0 ? '+' : ''}${r.dailyPct.toFixed(2)}%)</strong>`;
    drawDailyPnLChart();
  });
  dpCanvas.addEventListener('mouseleave', () => {
    dailyHoverIdx = -1; dpTip.classList.add('hidden'); drawDailyPnLChart();
  });

  window.addEventListener('resize', () => {
    drawEquityChart();
    drawStockCanvas();
    drawDailyPnLChart();
  });
}

// =========================================================================
// BOOTSTRAP
// =========================================================================
bindEvents();
const initialReadyPromise = initializeForCurrentScenario();

subscribeAuth(async (user) => {
  await initialReadyPromise;
  currentUser = user;
  updateAuthUI(user);
  if (!user) return;

  setSyncStatus('Đang tải tài khoản...', 'muted');
  try {
    const saved = await loadUserAccount(user.uid);
    if (saved.portfolio && isValidScenario(saved.portfolio.scenario)) {
      const scen = saved.portfolio.scenario;
      const ds = await fetchRealHistoryDataset(getHistoryFetchDays(scen), isLiveDailyMode(scen));
      restoreFromCloudData(state, saved.portfolio, saved.trades, saved.dailyLogs, ds);
      syncConfigInputsFromState();

      if (isLiveDailyMode(scen)) {
        // Automatically catch up any new closed HOSE trading days since last login!
        const caught = runLiveDailyCatchUp(state, ds, false);
        updateLiveMetaPills();
        setSourceBadge(
          ds.liveMeta?.clock?.isTradingLive
            ? `● LIVE HOSE (${ds.liveMeta?.latestTime || ''})`
            : `● LIVE HOSE · Phiên ${ds.endDate}`,
          'up'
        );
        startLivePolling();
        renderAll();
        if (caught.processedDays > 0) {
          await persistIncremental(caught.newTrades, caught.newLogs);
          setSyncStatus(`Tự động cập nhật +${caught.processedDays} phiên thật`, 'up');
        } else {
          setSyncStatus(`Đã tải tài khoản · ${ds.endDate}`, 'up');
        }
      } else {
        setSourceBadge(`Backtest Thật HOSE · ${ds.startDate} → ${ds.endDate}`, 'up');
        renderAll();
        setSyncStatus(`Đã tải tài khoản · Ngày ${state.dayIndex}`, 'up');
      }
    } else {
      // Automatically upgrade any legacy offline portfolio (or brand new account) to LIVE Paper Trade Daily!
      state.config.scenario = 'live_daily';
      if (saved.portfolio?.initialCapital) {
        state.config.initialCapital = Number(saved.portfolio.initialCapital);
      }
      await initializeForCurrentScenario();
      syncConfigInputsFromState();
      await persistFullState();
    }
  } catch (err) {
    console.error(err);
    setSyncStatus('Không thể tải dữ liệu tài khoản', 'down');
  }
});
