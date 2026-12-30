import './styles.css';
import {
  STOCK_UNIVERSE,
  createIntradayState,
  applyHistoryContext,
  applyIntradayFeed,
  evaluateIntradayMarket,
  getIntradayHoldingSummary,
  getIntradaySnapshot,
  executeIntradayBuy,
  executeIntradaySell,
  recordIntradaySnapshot,
  pushRadarLog,
  runIntradayBotCycle,
  buildIntradayPortfolioDoc,
  serializeIntradayTradeDoc,
  serializeIntradaySnapshotDoc,
  restoreIntradayFromCloud,
  formatVND,
  formatShortVND,
  formatPrice
} from './intraday-engine.js';
import {
  auth,
  signInWithGoogle,
  signOutUser,
  subscribeAuth,
  loadIntradayAccount,
  saveIntradayIncremental,
  replaceFullIntradayInCloud,
  loadEodPortfolioSummary
} from './firebase.js';

const GUEST_STORAGE_KEY = 'vnquant_live_intraday_guest_v1';

const state = createIntradayState();
let selectedSym = 'FPT';
let manualSide = 'BUY';
let activeTab = 'overview';
let prevPrices = {};
let eodSummary = null;
let countdownSec = 30;
let lastSnapshotMs = 0;
let feedTimer = null;
let tickTimer = null;
let isScanning = false;

function setSyncStatus(text, tone = 'muted') {
  const el = document.getElementById('sync-status');
  el.textContent = text;
  el.className = `badge ${tone === 'up' ? 'badge-up' : tone === 'down' ? 'badge-down' : 'muted'}`;
}

function getPriceColorClass(price, ref, ceil, floor) {
  if (!price || !ref) return 'vn-ref';
  if (ceil && price >= ceil) return 'vn-ceil';
  if (floor && price <= floor) return 'vn-floor';
  if (price > ref) return 'vn-up';
  if (price < ref) return 'vn-down';
  return 'vn-ref';
}

function saveGuestLocal() {
  try {
    const payload = {
      config: state.config,
      cash: state.cash,
      peakNav: state.peakNav,
      totalCashYield: state.totalCashYield,
      lastYieldIso: state.lastYieldIso,
      tradeIdCounter: state.tradeIdCounter,
      snapshotCounter: state.snapshotCounter,
      holdings: state.holdings,
      trades: state.trades.slice(-300),
      snapshots: state.snapshots.slice(-200)
    };
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore quota errors
  }
}

function restoreGuestLocal() {
  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return false;
    const p = JSON.parse(raw);
    if (!p || typeof p.cash !== 'number') return false;
    Object.assign(state.config, p.config || {});
    state.cash = p.cash;
    state.peakNav = p.peakNav || state.config.initialCapital;
    state.totalCashYield = p.totalCashYield || 0;
    state.lastYieldIso = p.lastYieldIso || '';
    state.tradeIdCounter = Math.max(1, p.tradeIdCounter || 1);
    state.snapshotCounter = Math.max(1, p.snapshotCounter || 1);
    state.holdings = Array.isArray(p.holdings) ? p.holdings : [];
    state.trades = Array.isArray(p.trades) ? p.trades : [];
    state.snapshots = Array.isArray(p.snapshots) ? p.snapshots : [];
    state.tradedToday = {};
    for (const t of state.trades) {
      if (t.iso) state.tradedToday[t.sym] = t.iso;
    }
    return true;
  } catch {
    return false;
  }
}

async function persistIncremental(newTrades = [], newSnapshots = []) {
  saveGuestLocal();
  const user = auth.currentUser;
  if (!user) return;
  try {
    setSyncStatus('Đang đồng bộ LIVE...', 'muted');
    const pDoc = buildIntradayPortfolioDoc(state, user.uid);
    const tDocs = newTrades.map((t) => serializeIntradayTradeDoc(t, user.uid));
    const sDocs = newSnapshots.map((s) => serializeIntradaySnapshotDoc(s, user.uid));
    await saveIntradayIncremental(user.uid, pDoc, tDocs, sDocs);
    setSyncStatus('Đã lưu LIVE lên Cloud', 'up');
  } catch (err) {
    console.error('Save intraday error:', err);
    setSyncStatus('Lỗi lưu Cloud', 'down');
  }
}

async function persistFullReset() {
  saveGuestLocal();
  const user = auth.currentUser;
  if (!user) return;
  try {
    setSyncStatus('Đang đồng bộ lại LIVE...', 'muted');
    const pDoc = buildIntradayPortfolioDoc(state, user.uid);
    const tDocs = state.trades.map((t) => serializeIntradayTradeDoc(t, user.uid));
    const sDocs = state.snapshots.map((s) => serializeIntradaySnapshotDoc(s, user.uid));
    await replaceFullIntradayInCloud(user.uid, pDoc, tDocs, sDocs);
    setSyncStatus('Đã đồng bộ LIVE lên Cloud', 'up');
  } catch (err) {
    console.error('Replace intraday error:', err);
    setSyncStatus('Lỗi đồng bộ Cloud', 'down');
  }
}

function syncConfigInputsFromState() {
  const cfg = state.config;
  document.getElementById('chk-live-bot').checked = Boolean(cfg.autoBot);
  document.getElementById('sel-scan-interval').value = String(cfg.scanIntervalSec || 30);
  document.getElementById('lcfg-capital').value = cfg.initialCapital;
  document.getElementById('lcfg-min-score').value = cfg.minBuyScore;
  document.getElementById('lcfg-sl').value = cfg.stopLossPct;
  document.getElementById('lcfg-tp').value = cfg.takeProfitPct;
  document.getElementById('lcfg-trail').value = cfg.trailingStopPct;
  document.getElementById('lcfg-weight').value = cfg.maxStockWeightPct;
  document.getElementById('lcfg-maxpos').value = cfg.maxPositions;
  document.getElementById('lcfg-cash-yield').value = cfg.cashYieldPct;
  document.getElementById('lcfg-regime').checked = Boolean(cfg.regimeFilter);
  document.getElementById('lcfg-strict-tplus').checked = Boolean(cfg.strictTPlus);
  document.getElementById('lcfg-afterhours').checked = Boolean(cfg.allowAfterHoursTest);
}

function readConfigInputs() {
  const cfg = state.config;
  cfg.initialCapital = Math.max(10000000, Math.min(100000000000, Number(document.getElementById('lcfg-capital').value) || 500000000));
  cfg.minBuyScore = Math.max(40, Math.min(95, Math.trunc(Number(document.getElementById('lcfg-min-score').value) || 66)));
  cfg.stopLossPct = Math.max(1, Math.min(30, Number(document.getElementById('lcfg-sl').value) || 4.5));
  cfg.takeProfitPct = Math.max(2, Math.min(100, Number(document.getElementById('lcfg-tp').value) || 12));
  cfg.trailingStopPct = Math.max(1, Math.min(20, Number(document.getElementById('lcfg-trail').value) || 3.5));
  cfg.maxStockWeightPct = Math.max(5, Math.min(100, Number(document.getElementById('lcfg-weight').value) || 22));
  cfg.maxPositions = Math.max(1, Math.min(15, Math.trunc(Number(document.getElementById('lcfg-maxpos').value) || 5)));
  cfg.cashYieldPct = Math.max(0, Math.min(15, Number(document.getElementById('lcfg-cash-yield').value) || 0));
  cfg.regimeFilter = document.getElementById('lcfg-regime').checked;
  cfg.strictTPlus = document.getElementById('lcfg-strict-tplus').checked;
  cfg.allowAfterHoursTest = document.getElementById('lcfg-afterhours').checked;
  cfg.autoBot = document.getElementById('chk-live-bot').checked;
  cfg.scanIntervalSec = Math.max(15, Math.min(300, parseInt(document.getElementById('sel-scan-interval').value, 10) || 30));
}

async function fetchHistoryContextOnce() {
  try {
    const res = await fetch('/api/market-history?days=60', { cache: 'no-store' });
    if (!res.ok) return;
    const ds = await res.json();
    applyHistoryContext(state, ds);
    evaluateIntradayMarket(state);
    pushRadarLog(state, 'info', `Đã nạp dữ liệu nền kỹ thuật 60 phiên (${state.vnDailyContext.label}).`);
    renderAll();
  } catch (err) {
    console.warn('History context load warning:', err?.message || err);
  }
}

async function fetchIntradayLiveOnce() {
  try {
    const res = await fetch('/api/intraday-live', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = await res.json();

    const oldMap = {};
    for (const [sym, q] of Object.entries(state.liveQuotes)) {
      oldMap[sym] = q.lastPrice;
    }
    prevPrices = oldMap;

    applyIntradayFeed(state, payload);

    // Record initial snapshot if none exists yet
    const nowMs = Date.now();
    let newSnap = null;
    if (state.snapshots.length === 0 || (state.liveClock?.isTradingLive && nowMs - lastSnapshotMs >= 60000)) {
      newSnap = recordIntradaySnapshot(state, 0);
      lastSnapshotMs = nowMs;
      if (auth.currentUser) {
        persistIncremental([], [newSnap]);
      } else {
        saveGuestLocal();
      }
    }

    renderAll();
    return true;
  } catch (err) {
    document.getElementById('live-phase-text').textContent = 'Mất kết nối tạm thời — đang thử lại...';
    console.warn('Intraday live poll error:', err?.message || err);
    return false;
  }
}

async function triggerBotScan(forceManual = false) {
  if (isScanning) return;
  isScanning = true;
  try {
    const ok = await fetchIntradayLiveOnce();
    if (!ok) return;
    const res = runIntradayBotCycle(state, forceManual);
    const newSnaps = [];
    if (res.newTrades.length > 0) {
      newSnaps.push(recordIntradaySnapshot(state, res.newTrades.length));
      lastSnapshotMs = Date.now();
      await persistIncremental(res.newTrades, newSnaps);
    } else if (forceManual) {
      saveGuestLocal();
    }
    renderAll();
  } finally {
    isScanning = false;
  }
}

function renderHeaderAndKpis() {
  const clock = state.liveClock;
  const vn = state.liveVnIndex;
  const snap = getIntradaySnapshot(state);

  const pulse = document.getElementById('live-pulse');
  const statusBadge = document.getElementById('live-status-badge');
  const phaseText = document.getElementById('live-phase-text');
  if (clock) {
    phaseText.textContent = `${clock.todayVN} · ${clock.phaseLabel}`;
    pulse.className = clock.isTradingLive ? 'pulse-dot' : 'pulse-dot idle';
    statusBadge.className = clock.isTradingLive ? 'badge badge-up' : 'badge muted';
    document.getElementById('hdr-vn-clock').textContent = clock.vnTime;
  }

  document.getElementById('live-provider-badge').textContent =
    state.liveProvider === 'VPS_ORDERBOOK'
      ? 'Sổ lệnh 3 bước giá (HOSE Live)'
      : 'Giá khớp trực tuyến HOSE';

  const breadthEl = document.getElementById('hdr-breadth-pill');
  if (vn && (vn.advances > 0 || vn.declines > 0)) {
    breadthEl.classList.remove('hidden');
    breadthEl.innerHTML = `<span class="vn-up">▲ ${vn.advances}</span> · <span class="vn-down">▼ ${vn.declines}</span> · <span class="vn-ceil">Trần ${vn.ceilingStocks}</span>`;
  } else {
    breadthEl.classList.add('hidden');
  }

  document.getElementById('live-commentary').textContent = state.latestCommentary;

  // Side-by-side comparison cards
  document.getElementById('cmp-live-nav').textContent = formatVND(snap.nav);
  const cmpLivePnl = document.getElementById('cmp-live-pnl');
  cmpLivePnl.textContent = `${snap.cumPnL >= 0 ? '+' : ''}${formatVND(snap.cumPnL)} (${snap.cumPct >= 0 ? '+' : ''}${snap.cumPct.toFixed(2)}%)`;
  cmpLivePnl.className = snap.cumPnL > 0 ? 'vn-up' : snap.cumPnL < 0 ? 'vn-down' : 'muted';
  document.getElementById('cmp-live-meta').textContent = `Đang giữ ${snap.positionsCount}/${state.config.maxPositions} mã (${snap.exposurePct.toFixed(1)}% CP) · ${state.trades.length} lệnh khớp`;

  if (eodSummary) {
    const eNav = Number(eodSummary.nav || 0);
    const eCap = Number(eodSummary.initialCapital || 500000000);
    const ePnl = eNav - eCap;
    const ePct = eCap > 0 ? (ePnl / eCap) * 100 : 0;
    document.getElementById('cmp-eod-nav').textContent = formatVND(eNav);
    const ePnlEl = document.getElementById('cmp-eod-pnl');
    ePnlEl.textContent = `${ePnl >= 0 ? '+' : ''}${formatVND(ePnl)} (${ePct >= 0 ? '+' : ''}${ePct.toFixed(2)}%)`;
    ePnlEl.className = ePnl > 0 ? 'vn-up' : ePnl < 0 ? 'vn-down' : 'muted';
    document.getElementById('cmp-eod-meta').textContent = `${eodSummary.name || 'Bản EOD'} · Cập nhật ngày ${eodSummary.currentDateStr || '--'}`;
  } else if (auth.currentUser) {
    document.getElementById('cmp-eod-nav').textContent = 'Chưa lưu EOD';
    document.getElementById('cmp-eod-pnl').textContent = 'Bấm "Lưu tài khoản" ở bản EOD để so sánh';
  }

  // KPI cards
  document.getElementById('kpi-nav').textContent = formatVND(snap.nav);
  document.getElementById('kpi-nav-sub').textContent = `Vốn gốc: ${formatVND(state.config.initialCapital)}`;

  const cumEl = document.getElementById('kpi-cum');
  cumEl.textContent = `${snap.cumPnL >= 0 ? '+' : ''}${formatVND(snap.cumPnL)}`;
  cumEl.className = `kpi-value tabular-nums ${snap.cumPnL > 0 ? 'vn-up' : snap.cumPnL < 0 ? 'vn-down' : ''}`;
  document.getElementById('kpi-cum-sub').textContent = `Tỷ suất: ${snap.cumPct >= 0 ? '+' : ''}${snap.cumPct.toFixed(2)}% · Max DD: ${snap.drawdownPct.toFixed(2)}%`;

  document.getElementById('kpi-cash').textContent = formatVND(snap.cash);
  const yieldStr = state.totalCashYield > 0 ? ` · Lãi nhàn rỗi +${formatShortVND(state.totalCashYield)}` : '';
  document.getElementById('kpi-stock-sub').textContent = `CP: ${formatShortVND(snap.stockValue)} (${snap.exposurePct.toFixed(1)}%) · ${snap.positionsCount}/${state.config.maxPositions} mã${yieldStr}`;

  const vnEl = document.getElementById('kpi-vnindex');
  if (vn && vn.close > 0) {
    vnEl.textContent = `${vn.close.toFixed(2)}`;
    vnEl.className = `kpi-value tabular-nums ${vn.chgPct > 0 ? 'vn-up' : vn.chgPct < 0 ? 'vn-down' : 'vn-ref'}`;
    document.getElementById('kpi-vnindex-sub').textContent = `${vn.change >= 0 ? '+' : ''}${vn.change.toFixed(2)} (${vn.chgPct >= 0 ? '+' : ''}${vn.chgPct.toFixed(2)}%) · Tăng ${state.regime.intradayBreadth}%`;
  }

  const sells = state.trades.filter((t) => t.side === 'SELL');
  const wins = sells.filter((t) => (t.realizedPnL || 0) > 0).length;
  document.getElementById('kpi-trades').textContent = `${state.trades.length} lệnh`;
  document.getElementById('kpi-regime-sub').textContent = sells.length > 0
    ? `Thắng ${wins}/${sells.length} (${((wins / sells.length) * 100).toFixed(0)}%) · ${state.regime.label}`
    : state.regime.label;

  document.getElementById('top-regime-badge').textContent = state.regime.label;
}

function renderOrderBookPanel() {
  const q = state.liveQuotes[selectedSym];
  const sc = state.scores[selectedSym];
  const meta = STOCK_UNIVERSE.find((m) => m.sym === selectedSym);
  document.getElementById('ob-title').textContent = `Sổ Lệnh 3 Bước Giá · ${selectedSym} (${meta?.sector || ''})`;
  document.getElementById('sel-ob-sym').value = selectedSym;

  if (!q) return;

  const pCls = getPriceColorClass(q.lastPrice, q.ref, q.ceil, q.floor);
  const lastEl = document.getElementById('ob-last');
  lastEl.textContent = formatPrice(q.lastPrice);
  lastEl.className = pCls;

  const chgEl = document.getElementById('ob-chg');
  chgEl.textContent = `(${q.chgPct >= 0 ? '+' : ''}${q.chgPct.toFixed(2)}%)`;
  chgEl.className = pCls;

  document.getElementById('ob-vwap').textContent = formatPrice(q.vwap);
  document.getElementById('ob-ref').textContent = formatPrice(q.ref);
  document.getElementById('ob-ceil').textContent = formatPrice(q.ceil);
  document.getElementById('ob-floor').textContent = formatPrice(q.floor);
  const obiEl = document.getElementById('ob-obi');
  obiEl.textContent = `${q.obi.toFixed(1)}%`;
  obiEl.className = q.obi >= 55 ? 'vn-up' : q.obi <= 45 ? 'vn-down' : 'vn-ref';

  document.getElementById('ob-sub').textContent = sc
    ? `Điểm Intraday AI: ${sc.score}/100 (${sc.signal}) · MA20: ${formatPrice(sc.ctx.ma20)} · RSI14: ${sc.ctx.rsi14.toFixed(0)}`
    : 'Sổ lệnh thực tế sàn HOSE';

  const maxVol = Math.max(100, ...q.bids.map((b) => b.vol), ...q.asks.map((a) => a.vol));
  document.getElementById('ob-bids').innerHTML = q.bids.map((b, i) => {
    const w = Math.min(100, (b.vol / maxVol) * 100);
    const pTxt = b.label ? b.label : (b.price > 0 ? formatPrice(b.price) : '--');
    const c = b.price > 0 ? getPriceColorClass(b.price, q.ref, q.ceil, q.floor) : 'muted';
    return `<div class="ob-row"><div class="ob-bar bid" style="width:${w}%"></div><span class="${c}"><strong>M${i + 1}: ${pTxt}</strong></span><span>${b.vol > 0 ? b.vol.toLocaleString('vi-VN') : '--'}</span></div>`;
  }).join('');

  document.getElementById('ob-asks').innerHTML = q.asks.map((a, i) => {
    const w = Math.min(100, (a.vol / maxVol) * 100);
    const pTxt = a.label ? a.label : (a.price > 0 ? formatPrice(a.price) : '--');
    const c = a.price > 0 ? getPriceColorClass(a.price, q.ref, q.ceil, q.floor) : 'muted';
    return `<div class="ob-row"><div class="ob-bar ask" style="width:${w}%"></div><span class="${c}"><strong>B${i + 1}: ${pTxt}</strong></span><span>${a.vol > 0 ? a.vol.toLocaleString('vi-VN') : '--'}</span></div>`;
  }).join('');

  renderManualTicketEst();
}

function renderManualTicketEst() {
  const q = state.liveQuotes[selectedSym];
  const qty = Math.floor((parseInt(document.getElementById('live-manual-qty').value, 10) || 0) / 100) * 100;
  const estEl = document.getElementById('live-ticket-est');
  if (!q) {
    estEl.textContent = 'Đang tải giá sổ lệnh...';
    return;
  }
  const fillPrice = manualSide === 'BUY'
    ? (q.ask1Vol > 0 && q.ask1 > 0 ? q.ask1 : q.lastPrice)
    : (q.bid1Vol > 0 && q.bid1 > 0 ? q.bid1 : q.lastPrice);
  const gross = fillPrice * qty;
  const fee = Math.round(gross * state.config.feeRate);
  const tax = manualSide === 'SELL' ? Math.round(gross * 0.001) : 0;
  const sum = getIntradayHoldingSummary(state, selectedSym);
  const extra = manualSide === 'BUY'
    ? `Sức mua: ${formatShortVND(state.cash)}`
    : `Khả dụng: ${sum ? sum.availQty.toLocaleString('vi-VN') : 0} cp`;
  estEl.textContent = `Khớp dự kiến @ ${formatPrice(fillPrice)} · Giá trị: ${formatVND(gross)} · Phí/thuế: ${formatVND(fee + tax)} · ${extra}`;
}

function renderRadarFeed() {
  document.getElementById('radar-count-badge').textContent = `${state.radarLogs.length} dòng`;
  const box = document.getElementById('radar-feed');
  if (!state.radarLogs.length) {
    box.innerHTML = '<div class="muted" style="padding:12px;text-align:center;">Đang chờ chu kỳ quét tiếp theo...</div>';
    return;
  }
  box.innerHTML = state.radarLogs.map((r) => `
    <div class="radar-item lvl-${r.level}">
      <span class="muted tabular-nums" style="white-space:nowrap;font-weight:700;">${r.timeStr}</span>
      <span>${r.message}</span>
    </div>
  `).join('');
}

function renderTopIntraday() {
  const rows = Object.values(state.scores)
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);

  document.getElementById('tbody-top-intraday').innerHTML = rows.map((sc) => {
    const q = state.liveQuotes[sc.sym];
    if (!q) return '';
    const pCls = getPriceColorClass(q.lastPrice, q.ref, q.ceil, q.floor);
    const sigCls = sc.signalTone === 'up' ? 'badge-up' : sc.signalTone === 'ceil' ? 'badge-ceil' : sc.signalTone === 'floor' ? 'badge-down' : 'muted';
    return `
      <tr class="row-click ${sc.sym === selectedSym ? 'row-selected' : ''}" data-sym="${sc.sym}">
        <td><strong>${sc.sym}</strong> <span class="muted" style="font-size:10px;">${sc.sector}</span></td>
        <td class="text-right tabular-nums ${pCls}"><strong>${formatPrice(q.lastPrice)}</strong></td>
        <td class="text-right tabular-nums ${pCls}">${q.chgPct >= 0 ? '+' : ''}${q.chgPct.toFixed(2)}%</td>
        <td>
          <div class="obi-wrap tabular-nums">
            <div class="obi-track"><div class="obi-fill" style="width:${q.obi}%"></div></div>
            <span style="font-size:11px;">${q.obi.toFixed(0)}%</span>
          </div>
        </td>
        <td class="text-right tabular-nums"><strong>${sc.score}</strong></td>
        <td><span class="badge ${sigCls}">${sc.signal}</span></td>
      </tr>
    `;
  }).join('');
}

function renderFullLiveBoard() {
  const queryText = (document.getElementById('live-search').value || '').trim().toUpperCase();
  const sector = document.getElementById('live-filter-sector').value;

  const list = STOCK_UNIVERSE.filter((m) => {
    if (sector !== 'ALL' && m.sector !== sector) return false;
    if (queryText && !m.sym.includes(queryText) && !m.name.toUpperCase().includes(queryText)) return false;
    return true;
  });

  document.getElementById('tbody-live-board').innerHTML = list.map((m) => {
    const q = state.liveQuotes[m.sym];
    const sc = state.scores[m.sym];
    if (!q) return '';
    const pCls = getPriceColorClass(q.lastPrice, q.ref, q.ceil, q.floor);
    const prevP = prevPrices[m.sym];
    const flashCls = prevP && q.lastPrice > prevP ? 'tick-up' : prevP && q.lastPrice < prevP ? 'tick-down' : '';
    const sigCls = sc?.signalTone === 'up' ? 'badge-up' : sc?.signalTone === 'ceil' ? 'badge-ceil' : sc?.signalTone === 'floor' ? 'badge-down' : 'muted';
    const nnCls = q.foreignNetVol > 0 ? 'vn-up' : q.foreignNetVol < 0 ? 'vn-down' : 'muted';
    const nnStr = q.foreignNetVol !== 0 ? `${q.foreignNetVol > 0 ? '+' : ''}${(q.foreignNetVol / 1000).toFixed(1)}k` : '0';

    return `
      <tr class="row-click ${m.sym === selectedSym ? 'row-selected' : ''} ${flashCls}" data-sym="${m.sym}">
        <td><strong>${m.sym}</strong></td>
        <td class="muted">${m.sector}</td>
        <td class="text-right tabular-nums vn-ref">${formatPrice(q.ref)}</td>
        <td class="text-right tabular-nums ${getPriceColorClass(q.bid1, q.ref, q.ceil, q.floor)}">${q.bid1Vol > 0 ? formatPrice(q.bid1) : '--'}</td>
        <td class="text-right tabular-nums ${pCls}"><strong>${formatPrice(q.lastPrice)}</strong></td>
        <td class="text-right tabular-nums ${pCls}">${q.chgPct >= 0 ? '+' : ''}${q.chgPct.toFixed(2)}%</td>
        <td class="text-right tabular-nums ${getPriceColorClass(q.ask1, q.ref, q.ceil, q.floor)}">${q.ask1Vol > 0 ? formatPrice(q.ask1) : '--'}</td>
        <td>
          <div class="obi-wrap tabular-nums">
            <div class="obi-track"><div class="obi-fill" style="width:${q.obi}%"></div></div>
            <span style="font-size:11px;">${q.obi.toFixed(0)}%</span>
          </div>
        </td>
        <td class="text-right tabular-nums">${formatPrice(q.vwap)}</td>
        <td class="text-right tabular-nums">${(q.volume / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}k</td>
        <td class="text-right tabular-nums ${nnCls}">${nnStr}</td>
        <td class="text-right tabular-nums"><strong>${sc ? sc.score : '--'}</strong></td>
        <td><span class="badge ${sigCls}">${sc ? sc.signal : '--'}</span></td>
      </tr>
    `;
  }).join('');
}

function renderHoldingsAndTrades() {
  const syms = [...new Set(state.holdings.map((h) => h.sym))];
  document.getElementById('live-holdings-badge').textContent = `${syms.length} vị thế`;

  const hBody = document.getElementById('tbody-live-holdings');
  if (!syms.length) {
    hBody.innerHTML = '<tr><td colspan="8" class="muted" style="text-align:center;padding:18px;">Chưa có cổ phiếu nào trong tài khoản LIVE Trong Ngày — đang nắm 100% tiền mặt.</td></tr>';
  } else {
    hBody.innerHTML = syms.map((sym) => {
      const s = getIntradayHoldingSummary(state, sym);
      if (!s) return '';
      const pCls = s.unrealizedPnL >= 0 ? 'vn-up' : 'vn-down';
      const tBadge = s.availQty > 0
        ? `<span class="badge badge-up">Khả dụng: ${s.availQty.toLocaleString('vi-VN')}</span>`
        : `<span class="badge muted">Chờ T+2.5 (${s.earliestAvailIso})</span>`;
      return `
        <tr>
          <td><strong>${sym}</strong></td>
          <td class="text-right tabular-nums">${s.totalQty.toLocaleString('vi-VN')}</td>
          <td class="text-right tabular-nums">${tBadge}</td>
          <td class="text-right tabular-nums">${formatPrice(s.avgPrice)}</td>
          <td class="text-right tabular-nums"><strong>${formatPrice(s.curPrice)}</strong></td>
          <td class="text-right tabular-nums">${formatVND(s.marketVal)}</td>
          <td class="text-right tabular-nums ${pCls}"><strong>${s.unrealizedPnL >= 0 ? '+' : ''}${formatVND(s.unrealizedPnL)} (${s.unrealizedPct >= 0 ? '+' : ''}${s.unrealizedPct.toFixed(2)}%)</strong></td>
          <td class="text-right">
            <button class="btn btn-sell-mp" data-sym="${sym}" ${s.availQty < 100 ? 'disabled' : ''}>Bán MP</button>
          </td>
        </tr>
      `;
    }).join('');
  }

  // Trade blotter
  const sells = state.trades.filter((t) => t.side === 'SELL');
  const netRealized = sells.reduce((a, t) => a + (t.realizedPnL || 0), 0);
  const totalFeeTax = state.trades.reduce((a, t) => a + (t.fee || 0) + (t.tax || 0), 0);
  document.getElementById('live-trade-summary').textContent =
    `${state.trades.length} lệnh · Lãi chốt: ${netRealized >= 0 ? '+' : ''}${formatVND(netRealized)} · Phí/thuế: ${formatVND(totalFeeTax)}`;

  const tBody = document.getElementById('tbody-live-trades');
  if (!state.trades.length) {
    tBody.innerHTML = '<tr><td colspan="11" class="muted" style="text-align:center;padding:18px;">Chưa có lệnh nào khớp trong tài khoản LIVE Trong Ngày.</td></tr>';
  } else {
    tBody.innerHTML = [...state.trades].reverse().map((t) => {
      const sCls = t.side === 'BUY' ? 'badge-up' : 'badge-down';
      const pnlCell = t.side === 'SELL' && t.realizedPnL !== null
        ? `<span class="${t.realizedPnL >= 0 ? 'vn-up' : 'vn-down'}"><strong>${t.realizedPnL >= 0 ? '+' : ''}${formatVND(t.realizedPnL)}</strong> (${t.realizedPct >= 0 ? '+' : ''}${Number(t.realizedPct).toFixed(2)}%)</span>`
        : '<span class="muted">--</span>';
      return `
        <tr>
          <td class="tabular-nums muted">#${t.seqId}</td>
          <td class="tabular-nums">${t.dateStr} <strong>${t.timeStr}</strong></td>
          <td><strong>${t.sym}</strong></td>
          <td><span class="badge ${sCls}">${t.side === 'BUY' ? 'MUA' : 'BÁN'}</span></td>
          <td><span class="badge muted">${t.source}</span></td>
          <td class="text-right tabular-nums">${t.qty.toLocaleString('vi-VN')}</td>
          <td class="text-right tabular-nums">${formatPrice(t.price)}</td>
          <td class="text-right tabular-nums">${formatVND(t.gross)}</td>
          <td class="text-right tabular-nums muted">${formatVND((t.fee || 0) + (t.tax || 0))}</td>
          <td class="text-right tabular-nums">${pnlCell}</td>
          <td style="font-size:11px;">${t.reason}</td>
        </tr>
      `;
    }).join('');
  }
}

function drawIntradayChart() {
  const canvas = document.getElementById('canvas-intraday');
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 40 || rect.height < 40) return;

  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const w = rect.width;
  const h = rect.height;
  const padL = 56;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const cw = w - padL - padR;
  const ch = h - padT - padB;

  ctx.clearRect(0, 0, w, h);
  const snaps = state.snapshots;
  document.getElementById('chart-points-badge').textContent = `${snaps.length} điểm live`;

  if (snaps.length < 2) {
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--muted') || '#94a3b8';
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Biểu đồ Live sẽ tự vẽ đường NAV vs VN-Index sau khi ghi nhận từ 2 nhịp live trở lên...', w / 2, h / 2);
    return;
  }

  const baseNav = snaps[0].nav || state.config.initialCapital;
  const baseVn = snaps.find((s) => s.vnIndex > 0)?.vnIndex || 1;

  const navPcts = snaps.map((s) => ((s.nav - baseNav) / baseNav) * 100);
  const vnPcts = snaps.map((s) => (s.vnIndex > 0 ? ((s.vnIndex - baseVn) / baseVn) * 100 : 0));

  let minY = Math.min(-0.5, ...navPcts, ...vnPcts);
  let maxY = Math.max(0.5, ...navPcts, ...vnPcts);
  const span = Math.max(0.5, maxY - minY);
  minY -= span * 0.12;
  maxY += span * 0.12;

  const toX = (i) => padL + (i / (snaps.length - 1)) * cw;
  const toY = (v) => padT + ((maxY - v) / (maxY - minY)) * ch;

  // Grid lines
  const mutedColor = getComputedStyle(document.documentElement).getPropertyValue('--muted') || '#94a3b8';
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.15)';
  ctx.lineWidth = 1;
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = mutedColor;
  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const val = minY + ((maxY - minY) * i) / 4;
    const y = toY(val);
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();
    ctx.fillText(`${val >= 0 ? '+' : ''}${val.toFixed(2)}%`, padL - 6, y + 4);
  }

  // Zero line
  const y0 = toY(0);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(padL, y0);
  ctx.lineTo(w - padR, y0);
  ctx.stroke();

  // VN-Index dashed line
  ctx.strokeStyle = '#60a5fa';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  vnPcts.forEach((v, i) => {
    const x = toX(i);
    const y = toY(v);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
  ctx.setLineDash([]);

  // NAV solid green line
  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  navPcts.forEach((v, i) => {
    const x = toX(i);
    const y = toY(v);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  // Trade markers
  snaps.forEach((s, i) => {
    if (s.tradesCount > 0) {
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(toX(i), toY(navPcts[i]), 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // X labels
  ctx.fillStyle = mutedColor;
  ctx.textAlign = 'center';
  const step = Math.max(1, Math.floor(snaps.length / 5));
  for (let i = 0; i < snaps.length; i += step) {
    ctx.fillText(snaps[i].timeStr.slice(0, 5), toX(i), h - 8);
  }
}

function renderAll() {
  renderHeaderAndKpis();
  renderOrderBookPanel();
  renderRadarFeed();
  renderTopIntraday();
  renderFullLiveBoard();
  renderHoldingsAndTrades();
  if (activeTab === 'overview') drawIntradayChart();
}

function switchTab(tab) {
  activeTab = tab;
  document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.tab-content').forEach((sec) => {
    sec.classList.toggle('hidden', sec.id !== `tab-${tab}`);
  });
  if (tab === 'overview') drawIntradayChart();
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

function startTimers() {
  if (feedTimer) clearInterval(feedTimer);
  if (tickTimer) clearInterval(tickTimer);

  // Poll live order book every 5 seconds
  feedTimer = setInterval(() => {
    if (document.visibilityState !== 'hidden') {
      fetchIntradayLiveOnce();
    }
  }, 5000);

  // 1-second countdown for Auto-Bot Intraday scan
  countdownSec = state.config.scanIntervalSec || 30;
  tickTimer = setInterval(() => {
    const cdEl = document.getElementById('hdr-countdown');
    if (!state.config.autoBot) {
      cdEl.textContent = 'Auto-Bot: TẮT';
      return;
    }
    countdownSec -= 1;
    if (countdownSec <= 0) {
      countdownSec = state.config.scanIntervalSec || 30;
      triggerBotScan(false);
    }
    cdEl.textContent = `Quét tiếp: ${countdownSec}s`;
  }, 1000);
}

function bindEvents() {
  // Theme toggle
  const savedTheme = localStorage.getItem('vnquant_theme');
  if (savedTheme === 'light') document.documentElement.classList.add('light');
  document.getElementById('btn-theme').addEventListener('click', () => {
    document.documentElement.classList.toggle('light');
    localStorage.setItem('vnquant_theme', document.documentElement.classList.contains('light') ? 'light' : 'dark');
    drawIntradayChart();
  });

  // Populate symbol selector
  const symSel = document.getElementById('sel-ob-sym');
  symSel.innerHTML = STOCK_UNIVERSE.map((m) => `<option value="${m.sym}">${m.sym} — ${m.sector}</option>`).join('');
  symSel.value = selectedSym;
  symSel.addEventListener('change', () => {
    selectedSym = symSel.value;
    renderOrderBookPanel();
  });

  // Tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Click rows in Top 10 or 36-stock Board
  document.getElementById('tbody-top-intraday').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-sym]');
    if (!tr) return;
    selectedSym = tr.dataset.sym;
    renderOrderBookPanel();
    renderTopIntraday();
  });
  document.getElementById('tbody-live-board').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-sym]');
    if (!tr) return;
    selectedSym = tr.dataset.sym;
    switchTab('overview');
    renderOrderBookPanel();
  });

  document.getElementById('live-search').addEventListener('input', renderFullLiveBoard);
  document.getElementById('live-filter-sector').addEventListener('change', renderFullLiveBoard);

  // Header controls
  document.getElementById('btn-scan-now').addEventListener('click', () => triggerBotScan(true));
  document.getElementById('btn-refresh-book').addEventListener('click', () => fetchIntradayLiveOnce());
  document.getElementById('chk-live-bot').addEventListener('change', (e) => {
    state.config.autoBot = e.target.checked;
    countdownSec = state.config.scanIntervalSec || 30;
    persistIncremental([], []);
    renderAll();
  });
  document.getElementById('sel-scan-interval').addEventListener('change', (e) => {
    state.config.scanIntervalSec = parseInt(e.target.value, 10) || 30;
    countdownSec = state.config.scanIntervalSec;
    persistIncremental([], []);
  });

  // Manual order ticket
  const btnBuy = document.getElementById('btn-live-side-buy');
  const btnSell = document.getElementById('btn-live-side-sell');
  btnBuy.addEventListener('click', () => {
    manualSide = 'BUY';
    btnBuy.className = 'btn btn-success';
    btnSell.className = 'btn';
    renderManualTicketEst();
  });
  btnSell.addEventListener('click', () => {
    manualSide = 'SELL';
    btnSell.className = 'btn btn-danger';
    btnBuy.className = 'btn';
    renderManualTicketEst();
  });
  document.getElementById('live-manual-qty').addEventListener('input', renderManualTicketEst);

  document.querySelectorAll('.live-pct-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pct = Number(btn.dataset.pct);
      const q = state.liveQuotes[selectedSym];
      if (!q) return;
      let qty = 0;
      if (manualSide === 'BUY') {
        const px = q.ask1Vol > 0 && q.ask1 > 0 ? q.ask1 : q.lastPrice;
        qty = Math.floor((state.cash * pct) / (px * (1 + state.config.feeRate)) / 100) * 100;
      } else {
        const sum = getIntradayHoldingSummary(state, selectedSym);
        qty = sum ? Math.floor((sum.availQty * pct) / 100) * 100 : 0;
      }
      document.getElementById('live-manual-qty').value = Math.max(100, qty);
      renderManualTicketEst();
    });
  });

  document.getElementById('btn-submit-live-order').addEventListener('click', async () => {
    const qty = parseInt(document.getElementById('live-manual-qty').value, 10) || 0;
    const msgEl = document.getElementById('live-order-msg');
    const res = manualSide === 'BUY'
      ? executeIntradayBuy(state, selectedSym, qty, 'TAY', 'Đặt lệnh mua tay khớp sổ lệnh LIVE')
      : executeIntradaySell(state, selectedSym, qty, 'TAY', 'Đặt lệnh bán tay khớp sổ lệnh LIVE');
    msgEl.textContent = res.msg;
    msgEl.className = res.ok ? 'vn-up' : 'vn-down';
    if (res.ok) {
      pushRadarLog(state, manualSide === 'BUY' ? 'up' : 'down', res.msg);
      const snapRow = recordIntradaySnapshot(state, 1);
      lastSnapshotMs = Date.now();
      renderAll();
      await persistIncremental([res.trade], [snapRow]);
    }
  });

  // 1-click Bán MP from Holdings table
  document.getElementById('tbody-live-holdings').addEventListener('click', async (e) => {
    const btn = e.target.closest('.btn-sell-mp');
    if (!btn) return;
    const sym = btn.dataset.sym;
    const sum = getIntradayHoldingSummary(state, sym);
    if (!sum || sum.availQty < 100) return;
    const res = executeIntradaySell(state, sym, sum.availQty, 'TAY', 'Bán MP tức thì khớp giá Mua 1 live');
    if (res.ok) {
      pushRadarLog(state, 'down', res.msg);
      const snapRow = recordIntradaySnapshot(state, 1);
      lastSnapshotMs = Date.now();
      renderAll();
      await persistIncremental([res.trade], [snapRow]);
    }
  });

  // Export CSV
  document.getElementById('btn-export-live-trades').addEventListener('click', () => {
    downloadCSV(
      'vnquant_live_trong_ngay.csv',
      ['STT', 'Ngay', 'GioVN', 'MaCP', 'Lenh', 'Nguon', 'KhoiLuong', 'GiaKhop', 'GiaTri', 'Phi', 'Thue', 'LaiLoChot', 'LaiLoPct', 'LyDo'],
      state.trades.map((t) => [t.seqId, t.dateStr, t.timeStr, t.sym, t.side, t.source, t.qty, t.price, t.gross, t.fee, t.tax, t.realizedPnL ?? '', t.realizedPct ?? '', t.reason])
    );
  });

  // Config & Reset
  document.getElementById('btn-apply-live-cfg').addEventListener('click', async () => {
    readConfigInputs();
    countdownSec = state.config.scanIntervalSec;
    evaluateIntradayMarket(state);
    renderAll();
    document.getElementById('lcfg-status').textContent = 'Đã lưu cấu hình Bot LIVE (giữ nguyên danh mục & lệnh hiện tại).';
    await persistIncremental([], []);
  });

  const resetAccount = async () => {
    readConfigInputs();
    const fresh = createIntradayState();
    Object.assign(fresh.config, state.config);
    fresh.cash = fresh.config.initialCapital;
    fresh.peakNav = fresh.config.initialCapital;
    fresh.dailyContext = state.dailyContext;
    fresh.vnDailyContext = state.vnDailyContext;
    fresh.liveQuotes = state.liveQuotes;
    fresh.liveVnIndex = state.liveVnIndex;
    fresh.liveClock = state.liveClock;
    fresh.liveProvider = state.liveProvider;
    fresh.liveSource = state.liveSource;
    Object.assign(state, fresh);
    evaluateIntradayMarket(state);
    recordIntradaySnapshot(state, 0);
    pushRadarLog(state, 'info', `Đã reset tài khoản LIVE Trong Ngày về vốn ${formatVND(state.config.initialCapital)}.`);
    renderAll();
    document.getElementById('lcfg-status').textContent = `Đã reset tài khoản LIVE về vốn ${formatVND(state.config.initialCapital)}!`;
    await persistFullReset();
  };

  document.getElementById('btn-reset-live').addEventListener('click', resetAccount);
  document.getElementById('btn-reset-live-cfg').addEventListener('click', resetAccount);

  // Auth
  document.getElementById('btn-google-signin').addEventListener('click', async () => {
    const res = await signInWithGoogle();
    if (res?.fallbackUrl) {
      const banner = document.getElementById('auth-fallback-banner');
      document.getElementById('auth-fallback-link').href = res.fallbackUrl;
      banner.classList.remove('hidden');
    }
  });
  document.getElementById('btn-signout').addEventListener('click', () => signOutUser());
  document.getElementById('btn-save-cloud').addEventListener('click', async () => {
    if (!auth.currentUser) {
      const res = await signInWithGoogle();
      if (res?.fallbackUrl) {
        const banner = document.getElementById('auth-fallback-banner');
        document.getElementById('auth-fallback-link').href = res.fallbackUrl;
        banner.classList.remove('hidden');
      }
      return;
    }
    await persistIncremental([], []);
  });

  window.addEventListener('resize', () => {
    if (activeTab === 'overview') drawIntradayChart();
  });
}

async function boot() {
  bindEvents();
  restoreGuestLocal();
  syncConfigInputsFromState();

  subscribeAuth(async (user) => {
    const btnIn = document.getElementById('btn-google-signin');
    const chip = document.getElementById('user-chip');
    if (user) {
      btnIn.classList.add('hidden');
      chip.classList.remove('hidden');
      document.getElementById('user-name').textContent = user.displayName || user.email || 'Trader';
      const av = document.getElementById('user-avatar');
      if (user.photoURL) {
        av.src = user.photoURL;
        av.classList.remove('hidden');
      }
      setSyncStatus('Đang tải tài khoản LIVE...', 'muted');
      try {
        const [cloud, eod] = await Promise.all([
          loadIntradayAccount(user.uid),
          loadEodPortfolioSummary(user.uid)
        ]);
        eodSummary = eod;
        if (cloud.portfolio) {
          restoreIntradayFromCloud(state, cloud);
          syncConfigInputsFromState();
          evaluateIntradayMarket(state);
          setSyncStatus('Đã đồng bộ tài khoản LIVE', 'up');
        } else {
          await persistFullReset();
        }
        renderAll();
      } catch (err) {
        console.error('Load intraday cloud error:', err);
        setSyncStatus('Lỗi tải tài khoản Cloud', 'down');
      }
    } else {
      btnIn.classList.remove('hidden');
      chip.classList.add('hidden');
      eodSummary = null;
      setSyncStatus('Chế độ dùng thử (lưu trình duyệt)', 'muted');
      renderAll();
    }
  });

  await Promise.all([fetchHistoryContextOnce(), fetchIntradayLiveOnce()]);
  startTimers();
}

boot();
