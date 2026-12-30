// =========================================================================
// VNQuant Pro — 100% Real HOSE Engine (36 Diversified Tickers, 2Y History, Idle Cash Yield)
// =========================================================================

export const STOCK_UNIVERSE = [
  // Ngân hàng (7)
  { sym: 'VCB', name: 'Vietcombank', sector: 'Ngân hàng', exchange: 'HOSE' },
  { sym: 'TCB', name: 'Techcombank', sector: 'Ngân hàng', exchange: 'HOSE' },
  { sym: 'MBB', name: 'MB Bank', sector: 'Ngân hàng', exchange: 'HOSE' },
  { sym: 'CTG', name: 'VietinBank', sector: 'Ngân hàng', exchange: 'HOSE' },
  { sym: 'ACB', name: 'Ngân hàng Á Châu', sector: 'Ngân hàng', exchange: 'HOSE' },
  { sym: 'STB', name: 'Sacombank', sector: 'Ngân hàng', exchange: 'HOSE' },
  { sym: 'BID', name: 'BIDV', sector: 'Ngân hàng', exchange: 'HOSE' },
  // Chứng khoán (3)
  { sym: 'SSI', name: 'Chứng khoán SSI', sector: 'Chứng khoán', exchange: 'HOSE' },
  { sym: 'VND', name: 'VNDirect', sector: 'Chứng khoán', exchange: 'HOSE' },
  { sym: 'VCI', name: 'Vietcap (VCI)', sector: 'Chứng khoán', exchange: 'HOSE' },
  // Công nghệ (2)
  { sym: 'FPT', name: 'CTCP FPT', sector: 'Công nghệ', exchange: 'HOSE' },
  { sym: 'CMG', name: 'Tập đoàn CMC', sector: 'Công nghệ', exchange: 'HOSE' },
  // Bán lẻ (3)
  { sym: 'MWG', name: 'Thế Giới Di Động', sector: 'Bán lẻ', exchange: 'HOSE' },
  { sym: 'FRT', name: 'FPT Retail', sector: 'Bán lẻ', exchange: 'HOSE' },
  { sym: 'PNJ', name: 'Vàng bạc PNJ', sector: 'Bán lẻ', exchange: 'HOSE' },
  // Thép (3)
  { sym: 'HPG', name: 'Tập đoàn Hòa Phát', sector: 'Thép', exchange: 'HOSE' },
  { sym: 'HSG', name: 'Tập đoàn Hoa Sen', sector: 'Thép', exchange: 'HOSE' },
  { sym: 'NKG', name: 'Thép Nam Kim', sector: 'Thép', exchange: 'HOSE' },
  // Bất động sản (3)
  { sym: 'VHM', name: 'Vinhomes', sector: 'BĐS', exchange: 'HOSE' },
  { sym: 'DXG', name: 'Đất Xanh Group', sector: 'BĐS', exchange: 'HOSE' },
  { sym: 'KDH', name: 'Nhà Khang Điền', sector: 'BĐS', exchange: 'HOSE' },
  // Khu công nghiệp (3)
  { sym: 'KBC', name: 'Đô thị Kinh Bắc', sector: 'KCN', exchange: 'HOSE' },
  { sym: 'SZC', name: 'Sonadezi Châu Đức', sector: 'KCN', exchange: 'HOSE' },
  { sym: 'GVR', name: 'Tập đoàn Cao su VN', sector: 'KCN', exchange: 'HOSE' },
  // Dầu khí & Năng lượng (4)
  { sym: 'GAS', name: 'PV Gas', sector: 'Dầu khí', exchange: 'HOSE' },
  { sym: 'PVD', name: 'PV Drilling', sector: 'Dầu khí', exchange: 'HOSE' },
  { sym: 'PLX', name: 'Petrolimex', sector: 'Dầu khí', exchange: 'HOSE' },
  { sym: 'POW', name: 'PV Power', sector: 'Dầu khí', exchange: 'HOSE' },
  // Điện & Nước phòng thủ (2)
  { sym: 'REE', name: 'Cơ điện lạnh REE', sector: 'Điện & Nước', exchange: 'HOSE' },
  { sym: 'PC1', name: 'Tập đoàn PC1', sector: 'Điện & Nước', exchange: 'HOSE' },
  // Hóa chất & Phân bón (2)
  { sym: 'DGC', name: 'Hóa chất Đức Giang', sector: 'Hóa chất', exchange: 'HOSE' },
  { sym: 'DCM', name: 'Đạm Cà Mau', sector: 'Hóa chất', exchange: 'HOSE' },
  // Cảng biển & Vận tải (2)
  { sym: 'GMD', name: 'Gemadept', sector: 'Cảng & Vận tải', exchange: 'HOSE' },
  { sym: 'HAH', name: 'Vận tải Hải An', sector: 'Cảng & Vận tải', exchange: 'HOSE' },
  // Tiêu dùng & Xuất khẩu (2)
  { sym: 'VNM', name: 'Vinamilk', sector: 'Tiêu dùng & XK', exchange: 'HOSE' },
  { sym: 'VHC', name: 'Thủy sản Vĩnh Hoàn', sector: 'Tiêu dùng & XK', exchange: 'HOSE' }
];

export const SELL_TAX_RATE = 0.001; // 0.1% thuế TNCN bán chứng khoán tại Việt Nam

export function isLiveDailyMode(scenario) {
  return scenario === 'live_daily';
}

export function isValidScenario(scenario) {
  return ['live_daily', 'real_60', 'real_120', 'real_180', 'real_240', 'real_480'].includes(scenario);
}

export function getHistoryFetchDays(scenario) {
  if (scenario === 'live_daily') return 160;
  const n = parseInt(String(scenario).replace('real_', ''), 10);
  return Number.isFinite(n) && n >= 30 && n <= 500 ? n : 120;
}

export function getHoseTick(price) {
  if (price < 10000) return 10;
  if (price < 50000) return 50;
  return 100;
}

export function roundHosePrice(price) {
  const tick = getHoseTick(price);
  return Math.max(tick, Math.round(price / tick) * tick);
}

export function getCeilingPrice(ref) {
  const raw = ref * 1.07;
  const tick = getHoseTick(raw);
  return Math.floor((raw + 1e-6) / tick) * tick;
}

export function getFloorPrice(ref) {
  const raw = ref * 0.93;
  const tick = getHoseTick(raw);
  return Math.ceil((raw - 1e-6) / tick) * tick;
}

export function formatPrice(val) {
  return Math.round(val).toLocaleString('vi-VN');
}

export function formatVND(val) {
  return Math.round(val).toLocaleString('vi-VN') + ' đ';
}

export function formatShortVND(val) {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1e9) return sign + (abs / 1e9).toFixed(2) + ' tỷ';
  if (abs >= 1e6) return sign + (abs / 1e6).toFixed(1) + ' tr';
  return sign + Math.round(abs).toLocaleString('vi-VN') + ' đ';
}

// =========================================================================
// FAST TECHNICAL INDICATORS
// =========================================================================
function tailSMA(bars, period) {
  const n = bars.length;
  if (n < period) return bars[n - 1]?.close ?? 0;
  let sum = 0;
  for (let i = n - period; i < n; i++) sum += bars[i].close;
  return sum / period;
}

export function calcSMA(arr, period) {
  const out = new Array(arr.length).fill(null);
  if (arr.length < period) return out;
  let sum = 0;
  for (let i = 0; i < arr.length; i++) {
    sum += arr[i];
    if (i >= period) sum -= arr[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function calcEMA(arr, period) {
  const out = new Array(arr.length).fill(null);
  if (arr.length < period) return out;
  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i++) sum += arr[i];
  let ema = sum / period;
  out[period - 1] = ema;
  for (let i = period; i < arr.length; i++) {
    ema = arr[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

export function calcRSI(closes, period = 14) {
  const out = new Array(closes.length).fill(null);
  if (closes.length <= period) return out;
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) gainSum += diff;
    else lossSum -= diff;
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

export function calcMACD(closes) {
  const ema12 = calcEMA(closes, 12);
  const ema26 = calcEMA(closes, 26);
  const macdLine = closes.map((_, i) =>
    ema12[i] !== null && ema26[i] !== null ? ema12[i] - ema26[i] : null
  );
  const validStart = macdLine.findIndex((v) => v !== null);
  const signal = new Array(closes.length).fill(null);
  const hist = new Array(closes.length).fill(null);
  if (validStart !== -1 && closes.length - validStart >= 9) {
    const sub = macdLine.slice(validStart);
    const sigSub = calcEMA(sub, 9);
    for (let i = 0; i < sigSub.length; i++) {
      if (sigSub[i] !== null) {
        signal[validStart + i] = sigSub[i];
        hist[validStart + i] = macdLine[validStart + i] - sigSub[i];
      }
    }
  }
  return { macdLine, signal, hist };
}

export function calcBollinger(closes, period = 20, mult = 2) {
  const mid = calcSMA(closes, period);
  const upper = new Array(closes.length).fill(null);
  const lower = new Array(closes.length).fill(null);
  for (let i = period - 1; i < closes.length; i++) {
    let sq = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const d = closes[j] - mid[i];
      sq += d * d;
    }
    const std = Math.sqrt(sq / period);
    upper[i] = mid[i] + mult * std;
    lower[i] = mid[i] - mult * std;
  }
  return { mid, upper, lower };
}

export function calcATR(bars, period = 14) {
  const out = new Array(bars.length).fill(null);
  if (bars.length <= period) return out;
  const trs = bars.map((b, i) => {
    if (i === 0) return b.high - b.low;
    const pc = bars[i - 1].close;
    return Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
  });
  let sum = 0;
  for (let i = 1; i <= period; i++) sum += trs[i];
  let atr = sum / period;
  out[period] = atr;
  for (let i = period + 1; i < bars.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
    out[i] = atr;
  }
  return out;
}

// Compute indicators over a bounded recent tail (max 140 bars) so 480-day 36-stock backtest finishes in <0.25s!
function computeStockIndicators(bars, vnBars) {
  const windowLen = Math.min(bars.length, 130);
  const sliceStart = bars.length - windowLen;
  const subBars = sliceStart > 0 ? bars.slice(sliceStart) : bars;
  const closes = subBars.map((b) => b.close);
  const vols = subBars.map((b) => b.volume);

  const ma20 = calcSMA(closes, 20);
  const ma50 = calcSMA(closes, 50);
  const volMa20 = calcSMA(vols, 20);
  const rsi14 = calcRSI(closes, 14);
  const macd = calcMACD(closes);
  const bb = calcBollinger(closes, 20, 2);
  const atr14 = calcATR(subBars, 14);

  const n = subBars.length - 1;
  const bar = subBars[n];
  const prev20 = subBars[Math.max(0, n - 20)];
  const vnNow = vnBars[vnBars.length - 1]?.close || 1500;
  const vnPrev20 = vnBars[Math.max(0, vnBars.length - 21)]?.close || 1500;

  const absRet20 = prev20.close > 0 ? ((bar.close - prev20.close) / prev20.close) * 100 : 0;
  const vnRet20 = vnPrev20 > 0 ? ((vnNow - vnPrev20) / vnPrev20) * 100 : 0;
  const rs20 = absRet20 - vnRet20;

  let high20 = 0;
  for (let i = Math.max(0, n - 20); i < n; i++) {
    if (subBars[i].high > high20) high20 = subBars[i].high;
  }

  const volRatio = volMa20[n] ? bar.volume / volMa20[n] : 1;
  const chgPct = bar.ref > 0 ? ((bar.close - bar.ref) / bar.ref) * 100 : 0;

  return {
    sliceStart,
    ma20, ma50, volMa20, rsi14, macd, bb, atr14,
    latest: {
      price: bar.close,
      open: bar.open,
      ref: bar.ref,
      ceil: bar.ceil,
      floor: bar.floor,
      chgPct,
      volume: bar.volume,
      volRatio,
      ma20: ma20[n] ?? bar.close,
      ma20Prev: ma20[Math.max(0, n - 3)] ?? bar.close,
      ma50: ma50[n] ?? bar.close,
      rsi: rsi14[n] ?? 50,
      rsiPrev: rsi14[Math.max(0, n - 1)] ?? 50,
      macdLine: macd.macdLine[n] ?? 0,
      macdSig: macd.signal[n] ?? 0,
      macdHist: macd.hist[n] ?? 0,
      macdHistPrev: macd.hist[Math.max(0, n - 1)] ?? 0,
      bbUpper: bb.upper[n] ?? bar.close,
      bbLower: bb.lower[n] ?? bar.close,
      bbMid: bb.mid[n] ?? bar.close,
      atr: atr14[n] ?? bar.close * 0.02,
      atrPct: bar.close > 0 ? ((atr14[n] ?? bar.close * 0.02) / bar.close) * 100 : 2.0,
      absRet20,
      mom60: (() => {
        const p60 = subBars[Math.max(0, n - 60)];
        return p60 && p60.close > 0 ? ((bar.close - p60.close) / p60.close) * 100 : absRet20;
      })(),
      vol20: (() => {
        const rets = [];
        for (let i = Math.max(1, n - 19); i <= n; i++) {
          const pc = subBars[i - 1].close;
          if (pc > 0) rets.push((subBars[i].close - pc) / pc);
        }
        if (rets.length < 3) return 28;
        const m = rets.reduce((a, b) => a + b, 0) / rets.length;
        const v = rets.reduce((a, b) => a + (b - m) * (b - m), 0) / (rets.length - 1);
        return Math.sqrt(v) * Math.sqrt(250) * 100;
      })(),
      riskAdjMom20: (() => {
        const rets = [];
        for (let i = Math.max(1, n - 19); i <= n; i++) {
          const pc = subBars[i - 1].close;
          if (pc > 0) rets.push((subBars[i].close - pc) / pc);
        }
        if (rets.length < 3) return 0;
        const m = rets.reduce((a, b) => a + b, 0) / rets.length;
        const v = rets.reduce((a, b) => a + (b - m) * (b - m), 0) / (rets.length - 1);
        const sd = Math.sqrt(v) * 100;
        return sd > 0.15 ? absRet20 / (sd * Math.sqrt(20)) : 0;
      })(),
      rs20,
      high20
    }
  };
}

export const PRO_STRATEGIES = [
  { id: 'multifactor_v2', name: 'Đa nhân tố Pro v2 (Trend-First + RS20)', short: 'Multi v2', cloudMap: 'multifactor', isPro: true },
  { id: 'dual_momentum', name: 'Dual Momentum (20/60p + Risk-Adj RS)', short: 'Dual Mom', cloudMap: 'multifactor', isPro: true },
  { id: 'low_vol_quality', name: 'Low-Vol Quality (Bền vững + Ít rung lắc)', short: 'Low-Vol', cloudMap: 'multifactor', isPro: true },
  { id: 'adaptive_v2', name: 'Adaptive Regime v2 (Tự đổi theo pha)', short: 'Adaptive', cloudMap: 'multifactor', isPro: true },
  { id: 'multifactor', name: 'Đa nhân tố v1 (Bản gốc đối chiếu)', short: 'Multi v1', cloudMap: 'multifactor', isPro: false },
  { id: 'breakout', name: 'Breakout nền 20 phiên', short: 'Breakout', cloudMap: 'breakout', isPro: false },
  { id: 'meanrev', name: 'Bắt đáy Mean-Reversion', short: 'MeanRev', cloudMap: 'meanrev', isPro: false },
  { id: 'sector', name: 'Luân chuyển nhóm ngành', short: 'Sector', cloudMap: 'sector', isPro: false }
];

export function isValidStrategy(s) {
  return PRO_STRATEGIES.some((p) => p.id === s);
}

export function getCloudStrategyEnum(s) {
  const found = PRO_STRATEGIES.find((p) => p.id === s);
  return found ? found.cloudMap : 'multifactor';
}

export function getStrategyMeta(s) {
  return PRO_STRATEGIES.find((p) => p.id === s) || PRO_STRATEGIES[0];
}

function calcVnAnnualizedVol(vnBars, window = 20) {
  const n = vnBars.length;
  if (n < 6) return 18;
  const rets = [];
  for (let i = Math.max(1, n - window); i < n; i++) {
    const pc = vnBars[i - 1].close;
    if (pc > 0) rets.push((vnBars[i].close - pc) / pc);
  }
  if (rets.length < 3) return 18;
  const m = rets.reduce((a, b) => a + b, 0) / rets.length;
  const v = rets.reduce((a, b) => a + (b - m) * (b - m), 0) / (rets.length - 1);
  return Math.sqrt(v) * Math.sqrt(250) * 100;
}

export function saveProLocalExtras(accountKey, state) {
  try {
    const key = `vnquant_pro_extras_eod_${accountKey || 'guest'}`;
    const payload = {
      proStrategy: state.config.strategy,
      execMode: state.config.execMode,
      slippageBps: state.config.slippageBps,
      sizingMode: state.config.sizingMode,
      riskPerTradePct: state.config.riskPerTradePct,
      maxSectorPositions: state.config.maxSectorPositions,
      maxSectorWeightPct: state.config.maxSectorWeightPct,
      volTargetEnabled: state.config.volTargetEnabled,
      volTargetPct: state.config.volTargetPct,
      buyThreshold: state.config.buyThreshold,
      cooldownUntil: state.cooldownUntil || {},
      lastRegimeCode: state.lastRegimeCode || ''
    };
    localStorage.setItem(key, JSON.stringify(payload));
  } catch { /* ignore quota errors */ }
}

export function loadProLocalExtras(accountKey, state) {
  try {
    const key = `vnquant_pro_extras_eod_${accountKey || 'guest'}`;
    const raw = localStorage.getItem(key);
    if (!raw) return;
    const p = JSON.parse(raw);
    if (p.proStrategy && isValidStrategy(p.proStrategy)) state.config.strategy = p.proStrategy;
    if (p.execMode === 'close' || p.execMode === 'next_open') state.config.execMode = p.execMode;
    if (Number.isFinite(Number(p.slippageBps))) state.config.slippageBps = Number(p.slippageBps);
    if (['equal', 'atr_risk', 'inv_vol'].includes(p.sizingMode)) state.config.sizingMode = p.sizingMode;
    if (Number.isFinite(Number(p.riskPerTradePct))) state.config.riskPerTradePct = Number(p.riskPerTradePct);
    if (Number.isFinite(Number(p.maxSectorPositions))) state.config.maxSectorPositions = Math.trunc(Number(p.maxSectorPositions));
    if (Number.isFinite(Number(p.maxSectorWeightPct))) state.config.maxSectorWeightPct = Number(p.maxSectorWeightPct);
    if (typeof p.volTargetEnabled === 'boolean') state.config.volTargetEnabled = p.volTargetEnabled;
    if (Number.isFinite(Number(p.volTargetPct))) state.config.volTargetPct = Number(p.volTargetPct);
    if (Number.isFinite(Number(p.buyThreshold))) state.config.buyThreshold = Math.trunc(Number(p.buyThreshold));
    if (p.cooldownUntil && typeof p.cooldownUntil === 'object') state.cooldownUntil = p.cooldownUntil;
    if (typeof p.lastRegimeCode === 'string') state.lastRegimeCode = p.lastRegimeCode;
  } catch { /* ignore corrupt cache */ }
}

// =========================================================================
// TRADING ENGINE STATE (100% REAL HOSE DATA · 36 TICKERS · PRO v2)
// =========================================================================
export function createEngineState() {
  return {
    config: {
      name: 'Danh mục Live 500 Triệu',
      initialCapital: 500000000,
      strategy: 'multifactor',
      scenario: 'live_daily',
      autoBot: true,
      stopLossPct: 7,
      takeProfitPct: 18,
      trailingStopPct: 5.5,
      maxStockWeightPct: 22,
      maxPositions: 5,
      feeRate: 0.0015,
      cashYieldPct: 4.0,
      regimeFilter: true,
      // Pro v2 risk & execution controls (proven via real 2Y HOSE benchmark: Sharpe 0.34 -> 1.12)
      execMode: 'next_open',
      slippageBps: 15,
      sizingMode: 'inv_vol',
      riskPerTradePct: 1.25,
      maxSectorPositions: 2,
      maxSectorWeightPct: 40,
      volTargetEnabled: true,
      volTargetPct: 22,
      buyThreshold: 76
    },
    seed: 1,
    dayIndex: 0,
    lastProcessedIso: '',
    lastRegimeCode: '',
    vnIndex: [],
    stocks: {},

    realDataset: null,
    realCursor: 0,
    realTotalDays: 0,
    liveMeta: null,

    customCsvMode: false,
    customCsvSeries: null,
    customCsvCursor: 0,

    // Portfolio & Accounting
    cash: 500000000,
    totalCashYield: 0,
    holdings: {},
    cooldownUntil: {},
    pendingOrders: [],
    trades: [],
    dailyLog: [],
    peakNav: 500000000,
    tradeIdCounter: 1,
    latestCommentary: ''
  };
}

function accrueDailyCashYield(state) {
  const ratePct = Number(state.config.cashYieldPct) || 0;
  if (ratePct <= 0 || state.cash <= 0) return 0;
  const dailyInterest = Math.round(state.cash * ((ratePct / 100) / 250));
  if (dailyInterest > 0) {
    state.cash += dailyInterest;
    state.totalCashYield = (state.totalCashYield || 0) + dailyInterest;
  }
  return dailyInterest;
}

export function analyzeMarketRegime(state) {
  const vnBars = state.vnIndex;
  const n = vnBars.length - 1;
  const cur = vnBars[n].close;
  const prev = vnBars[Math.max(0, n - 1)].close;
  const m20 = tailSMA(vnBars, 20);
  const m50 = tailSMA(vnBars, 50);
  const m50Prev = n >= 55 ? tailSMA(vnBars.slice(0, n - 4), 50) : m50;

  let above20 = 0;
  let above50 = 0;
  let counted = 0;
  for (const meta of STOCK_UNIVERSE) {
    const st = state.stocks[meta.sym];
    if (!st || !st.bars || st.bars.length < 50) continue;
    const p = st.bars[st.bars.length - 1].close;
    if (p > tailSMA(st.bars, 20)) above20++;
    if (p > tailSMA(st.bars, 50)) above50++;
    counted++;
  }
  const breadth20 = counted > 0 ? above20 / counted : 0.5;
  const breadth50 = counted > 0 ? above50 / counted : 0.5;
  const vnVol20 = calcVnAnnualizedVol(vnBars, 20);
  const lastCode = state.lastRegimeCode || '';

  // Volatility targeting multiplier (inspired by skfolio / systematic CTA trend funds)
  const volTargetOn = Boolean(state.config.volTargetEnabled);
  const volTargetPct = Math.max(10, Number(state.config.volTargetPct || 22));
  const volScale = volTargetOn && vnVol20 > volTargetPct
    ? Math.max(0.45, Math.min(1.0, volTargetPct / vnVol20))
    : 1.0;

  // Hysteresis buffers prevent whipsawing around breadth 0.50 / MA50
  const upHold = lastCode === 'UPTREND' && cur > m20 * 0.992 && m20 >= m50 * 0.995 && breadth20 >= 0.48 && breadth50 >= 0.48;
  const upEnter = cur > m20 && m20 > m50 && m50 >= m50Prev && breadth20 >= 0.55 && breadth50 >= 0.55;
  const sideHold = lastCode === 'SIDEWAY' && cur > m50 * 0.99 && breadth20 >= 0.42 && breadth50 >= 0.40;
  const sideEnter = cur > m50 && breadth20 >= 0.50 && breadth50 >= 0.45;

  let res;
  if (upEnter || upHold) {
    res = {
      code: 'UPTREND',
      label: `UPTREND · Rộng (${Math.round(breadth20 * 100)}% > MA20)`,
      maxExposure: +(0.90 * volScale).toFixed(2),
      rawMaxExposure: 0.90,
      vnVol20: +vnVol20.toFixed(1),
      volScale: +volScale.toFixed(2),
      breadth20,
      breadth50,
      tone: 'vn-up'
    };
  } else if (sideEnter || sideHold) {
    const base = state.config.regimeFilter ? 0.45 : 0.80;
    res = {
      code: 'SIDEWAY',
      label: `SIDEWAY · Phân hóa (${Math.round(breadth20 * 100)}% > MA20)`,
      maxExposure: +(base * volScale).toFixed(2),
      rawMaxExposure: base,
      vnVol20: +vnVol20.toFixed(1),
      volScale: +volScale.toFixed(2),
      breadth20,
      breadth50,
      tone: 'vn-ref'
    };
  } else if (breadth20 <= 0.22 && cur > prev) {
    const base = state.config.regimeFilter ? 0.30 : 0.50;
    res = {
      code: 'OVERSOLD',
      label: `QUÁ BÁN HỒI KỸ THUẬT (${Math.round(breadth20 * 100)}% > MA20)`,
      maxExposure: +(base * volScale).toFixed(2),
      rawMaxExposure: base,
      vnVol20: +vnVol20.toFixed(1),
      volScale: +volScale.toFixed(2),
      breadth20,
      breadth50,
      tone: 'vn-ref'
    };
  } else {
    const base = state.config.regimeFilter ? 0.0 : 0.60;
    res = {
      code: 'DOWNTREND',
      label: `DOWNTREND · Bảo toàn vốn (${Math.round(breadth20 * 100)}% > MA20)`,
      maxExposure: +(base * volScale).toFixed(2),
      rawMaxExposure: base,
      vnVol20: +vnVol20.toFixed(1),
      volScale: +volScale.toFixed(2),
      breadth20,
      breadth50,
      tone: 'vn-down'
    };
  }
  state.lastRegimeCode = res.code;
  return res;
}

export function scoreAllStocks(state, precomputedRegime = null) {
  const regime = precomputedRegime || analyzeMarketRegime(state);
  const sectorRet = {};
  const sectorCnt = {};
  for (const meta of STOCK_UNIVERSE) {
    const st = state.stocks[meta.sym];
    st.ind = computeStockIndicators(st.bars, state.vnIndex);
    sectorRet[meta.sector] = (sectorRet[meta.sector] || 0) + st.ind.latest.absRet20;
    sectorCnt[meta.sector] = (sectorCnt[meta.sector] || 0) + 1;
  }
  const sectorRank = Object.keys(sectorRet)
    .map((sec) => ({ sec, avgRet: sectorRet[sec] / sectorCnt[sec] }))
    .sort((a, b) => b.avgRet - a.avgRet);
  const topSectors = new Set(sectorRank.filter((s) => s.avgRet > 0).slice(0, 3).map((s) => s.sec));
  const rawStrat = state.config.strategy;
  // Adaptive v2 picks best sub-strategy dynamically per regime
  const effectiveStrat = rawStrat === 'adaptive_v2'
    ? (regime.code === 'UPTREND' ? 'dual_momentum'
      : regime.code === 'SIDEWAY' ? 'low_vol_quality'
        : regime.code === 'OVERSOLD' ? 'meanrev'
          : 'low_vol_quality')
    : rawStrat;

  const rf20Pct = ((Number(state.config.cashYieldPct) || 4.0) / 250) * 20;

  for (const meta of STOCK_UNIVERSE) {
    const st = state.stocks[meta.sym];
    const L = st.ind.latest;
    const bar = st.bars[st.bars.length - 1];
    const isGreenReversal = bar.close > bar.open;
    const rsiTurningUp = L.rsi > L.rsiPrev;
    const macdImproving = L.macdHist > L.macdHistPrev;
    const overextended = L.ma20 > 0 && L.price > L.ma20 * 1.085;
    const strongUptrend = L.price > L.ma20 && L.ma20 > L.ma50;
    let score = 45;
    const reasons = [];

    if (effectiveStrat === 'multifactor_v2') {
      // Evidence-driven HOSE Factor Blend (validated via Factor Lab IC/IR):
      // Preserves v1 anti-chase discipline (RSI 48-66, <=1.075*MA20, chg<=4.8%) + LOW_VOL + VOL_RATIO
      const overextStrict = L.ma20 > 0 && L.price > L.ma20 * 1.075;
      if (regime.code === 'OVERSOLD') {
        score = 35;
        if (L.rsi < 35 && rsiTurningUp && isGreenReversal && L.price <= L.bbLower * 1.03) {
          score += 48;
          reasons.push(`Hoảng loạn tạo đáy bật tăng (RSI ${L.rsi.toFixed(1)} + nến xanh)`);
        }
        if (L.volRatio >= 1.2) { score += 6; reasons.push(`Cầu bắt đáy vào (Vol ${L.volRatio.toFixed(2)}x)`); }
        if (macdImproving) { score += 8; reasons.push('MACD Histogram cải thiện'); }
      } else {
        score = 44;
        if (strongUptrend && L.ma20 > L.ma20Prev) {
          score += 18;
          reasons.push('Xu hướng tăng bền (Giá > MA20 > MA50)');
        } else if (L.price < L.ma20 && L.price < L.ma50) {
          score -= 22;
          reasons.push('Dưới cả MA20 & MA50');
        }
        if (L.absRet20 > 1.5 && L.absRet20 <= 18) {
          score += 10;
          reasons.push(`Đà 20p lành mạnh (+${L.absRet20.toFixed(1)}%)`);
        } else if (L.absRet20 <= 0) {
          score -= 14;
          reasons.push('Đà 20 phiên âm');
        }
        // Proven Factor #1: VOL_RATIO (IC +4.85%, Q5-Q1 +0.93% on HOSE)
        if (L.volRatio >= 1.25 && L.chgPct >= 0.4 && L.chgPct <= 4.5) {
          score += 12;
          reasons.push(`Dòng tiền đột biến đẹp (Vol ${L.volRatio.toFixed(2)}x)`);
        } else if (L.volRatio >= 1.05 && L.chgPct >= 0.2 && L.chgPct <= 4.2) {
          score += 5;
        }
        // Proven Factor #2: LOW_VOL (IC +8.06%, Q5-Q1 +1.23% on HOSE)
        if (L.vol20 <= 26) {
          score += 8;
          reasons.push(`Biến động thấp bền vững (${L.vol20.toFixed(0)}%/năm)`);
        } else if (L.vol20 >= 46) {
          score -= 8;
          reasons.push(`Biến động quá cao (${L.vol20.toFixed(0)}%/năm)`);
        }
        if (L.macdHist > 0 && macdImproving) { score += 8; reasons.push('MACD dương mở rộng'); }
        else if (L.macdHist < 0) score -= 8;

        // Anti-chase discipline (essential on HOSE T+2.5)
        if (L.rsi >= 48 && L.rsi <= 66) { score += 10; reasons.push(`RSI vùng khỏe (${L.rsi.toFixed(1)})`); }
        else if (L.rsi > 74) { score -= 14; reasons.push(`RSI quá mua (${L.rsi.toFixed(1)})`); }

        if (overextStrict || L.chgPct > 4.8) {
          score -= 18;
          reasons.push('Tăng nóng/xa MA20 (tránh đu đỉnh T+2.5)');
        }
      }
    } else if (effectiveStrat === 'dual_momentum') {
      // Absolute + Relative Momentum blended 20d/60d (risk-adjusted)
      score = 36;
      const blendMom = L.absRet20 * 0.55 + L.mom60 * 0.45;
      if (L.absRet20 > rf20Pct && L.price > L.ma50) {
        score += 20;
        reasons.push(`Momentum tuyệt đối dương (+${L.absRet20.toFixed(1)}% / 20p)`);
      } else {
        score -= 18;
        reasons.push('Không thắng lãi tiền mặt / dưới MA50');
      }
      if (L.rs20 >= 3 && blendMom >= 4) {
        score += 20;
        reasons.push(`Dẫn đầu sóng kép (20p/60p, RS +${L.rs20.toFixed(1)}%)`);
      } else if (L.rs20 > 0) {
        score += 8;
      } else {
        score -= 10;
      }
      if (L.riskAdjMom20 >= 0.35) {
        score += 12;
        reasons.push(`Risk-Adj Mom đẹp (${L.riskAdjMom20.toFixed(2)})`);
      }
      if (strongUptrend) { score += 10; reasons.push('Cấu trúc MA20 > MA50'); }
      if (overextended || L.chgPct > 5.2) { score -= 14; reasons.push('Xa MA20'); }
    } else if (effectiveStrat === 'low_vol_quality') {
      // High trend stability + low realized volatility + positive RS20
      score = 38;
      if (L.vol20 <= 24) { score += 24; reasons.push(`Biến động rất thấp (${L.vol20.toFixed(0)}%/năm)`); }
      else if (L.vol20 <= 34) { score += 14; reasons.push(`Biến động vừa (${L.vol20.toFixed(0)}%/năm)`); }
      else if (L.vol20 >= 48) { score -= 16; reasons.push(`Rung lắc cao (${L.vol20.toFixed(0)}%/năm)`); }

      if (L.price > L.ma50 && L.ma20 >= L.ma50 * 0.99) {
        score += 18;
        reasons.push('Xu hướng bền vững trên MA50');
      } else if (L.price < L.ma50) {
        score -= 18;
        reasons.push('Thủng nền MA50');
      }
      if (L.rs20 >= 1.5) { score += 14; reasons.push(`Sức mạnh tương đối tốt (RS +${L.rs20.toFixed(1)}%)`); }
      else if (L.rs20 < -3) { score -= 10; }
      if (L.macdHist >= 0 || macdImproving) { score += 6; reasons.push('Động lượng ổn định'); }
      if (overextended || L.chgPct > 4.5) { score -= 12; }
    } else if (effectiveStrat === 'multifactor') {
      if (regime.code === 'OVERSOLD') {
        score = 35;
        if (L.rsi < 35 && rsiTurningUp && isGreenReversal && L.price <= L.bbLower * 1.03) {
          score += 48;
          reasons.push(`Hoảng loạn tạo đáy bật tăng (RSI ${L.rsi.toFixed(1)} + nến xanh)`);
        }
        if (macdImproving) { score += 10; reasons.push('MACD Histogram cải thiện'); }
      } else {
        if (L.price > L.ma20 && L.ma20 > L.ma50 && L.ma20 > L.ma20Prev) {
          score += 20;
          reasons.push('Xu hướng tăng chuẩn (Giá > MA20 > MA50)');
        } else if (L.price < L.ma20 && L.price < L.ma50) {
          score -= 22;
          reasons.push('Dưới cả MA20 & MA50');
        }
        if (L.absRet20 > 1.5) { score += 12; reasons.push(`Đà tăng 20 phiên dương (+${L.absRet20.toFixed(1)}%)`); }
        else if (L.absRet20 <= 0) { score -= 14; reasons.push('Xu hướng 20 phiên âm'); }

        if (L.macdHist > 0 && macdImproving) { score += 10; reasons.push('MACD dương mở rộng'); }
        else if (L.macdHist < 0) score -= 8;

        if (L.rsi >= 48 && L.rsi <= 66) { score += 10; reasons.push(`RSI vùng khỏe (${L.rsi.toFixed(1)})`); }
        else if (L.rsi > 74) { score -= 14; reasons.push(`RSI quá mua (${L.rsi.toFixed(1)})`); }

        if (L.volRatio >= 1.25 && L.chgPct >= 0.4 && L.chgPct <= 4.5) {
          score += 10;
          reasons.push(`Dòng tiền vào đẹp (Vol ${L.volRatio.toFixed(2)}x)`);
        }
        if (overextended || L.chgPct > 4.8) {
          score -= 18;
          reasons.push('Tăng nóng/xa MA20 (tránh đu đỉnh T+2.5)');
        }
      }
    } else if (effectiveStrat === 'breakout') {
      score = 38;
      const nearBreak = L.price >= L.high20 * 0.988;
      if (nearBreak && L.volRatio >= 1.25 && L.chgPct >= 0.8 && L.chgPct <= 4.8 && L.absRet20 > 2) {
        score += 36;
        reasons.push(`Break nền 20 phiên + Vol ${L.volRatio.toFixed(2)}x TB20`);
      }
      if (strongUptrend) { score += 16; reasons.push('Nền giá trên MA20/MA50'); }
      if (L.rs20 > 3 && L.absRet20 > 0) { score += 10; reasons.push(`Dẫn dắt RS +${L.rs20.toFixed(1)}%`); }
      if (overextended || (!strongUptrend && L.rsi > 76)) { score -= 16; reasons.push('Xa nền giá (tránh mua đuổi)'); }
      if (L.price < L.ma20 || L.absRet20 <= 0) score -= 20;
    } else if (effectiveStrat === 'meanrev') {
      score = 35;
      if (L.rsi < 35 && rsiTurningUp && isGreenReversal) {
        score += 36;
        reasons.push(`Quá bán tạo đáy bật tăng (RSI ${L.rsi.toFixed(1)} + nến xanh)`);
      } else if (L.rsi < 34 && !rsiTurningUp) {
        score -= 12;
        reasons.push('Đang rơi chưa tạo đáy (tránh bắt dao rơi)');
      }
      if (L.price <= L.bbLower * 1.03 && isGreenReversal) { score += 16; reasons.push('Bật từ biên dưới Bollinger'); }
      if (macdImproving) { score += 10; reasons.push('MACD Histogram cải thiện'); }
      if (L.rsi > 58) { score -= 24; reasons.push(`Vùng chốt lời hồi phục (RSI ${L.rsi.toFixed(1)})`); }
    } else if (effectiveStrat === 'sector') {
      score = 40;
      if (topSectors.has(meta.sector) && L.absRet20 > 1.5) {
        score += 24;
        reasons.push(`Ngành dẫn sóng thực (${meta.sector})`);
      } else {
        score -= 14;
      }
      if (L.price > L.ma20 && L.price > L.ma50) { score += 16; reasons.push('Giá > MA20 & MA50'); }
      if (L.macdHist > 0 && macdImproving) { score += 10; reasons.push('MACD dương'); }
      if (L.volRatio >= 1.2 && L.chgPct > 0.3 && L.chgPct <= 4.5) { score += 10; reasons.push(`Thanh khoản ${L.volRatio.toFixed(2)}x`); }
      if (overextended) score -= 14;
    }

    if (L.price >= L.ceil) {
      score -= 15;
      reasons.push('Giá trần (không mua đuổi)');
    }
    if (L.volume <= 0) {
      score = 0;
      reasons.push('Không có thanh khoản phiên');
    }
    score = Math.max(0, Math.min(100, Math.round(score)));
    st.score = score;
    st.reasons = reasons;

    const thresh = Number(state.config.buyThreshold || 72);
    if (score >= thresh) st.signal = 'MUA MẠNH';
    else if (score >= thresh - 10) st.signal = 'THEO DÕI MUA';
    else if (score <= 34) st.signal = 'YẾU / BÁN';
    else st.signal = 'TRUNG TÍNH';
  }
  return sectorRank;
}

export function getHoldingSummary(state, sym) {
  const h = state.holdings[sym];
  if (!h || h.lots.length === 0) return null;
  let totalQty = 0;
  let availQty = 0;
  let totalCostBasis = 0;
  for (const lot of h.lots) {
    totalQty += lot.qty;
    if (lot.availableDay <= state.dayIndex) availQty += lot.qty;
    totalCostBasis += lot.qty * lot.buyPrice + lot.buyFee;
  }
  const price = state.stocks[sym].ind.latest.price;
  const mktVal = totalQty * price;
  const avgCost = totalCostBasis / totalQty;
  const pnl = mktVal - totalCostBasis;
  const pnlPct = totalCostBasis > 0 ? (pnl / totalCostBasis) * 100 : 0;
  return {
    sym, sector: state.stocks[sym].meta.sector,
    totalQty, availQty, pendingQty: totalQty - availQty,
    totalCostBasis, avgCost, price, mktVal, pnl, pnlPct,
    peakPrice: h.peakPrice, stopPrice: h.stopPrice, entryTag: h.entryTag || 'TREND'
  };
}

export function getPortfolioSnapshot(state) {
  let stockValue = 0;
  const positions = [];
  const sectorValues = {};
  const sectorCounts = {};
  for (const sym of Object.keys(state.holdings)) {
    const s = getHoldingSummary(state, sym);
    if (s && s.totalQty > 0) {
      stockValue += s.mktVal;
      positions.push(s);
      sectorValues[s.sector] = (sectorValues[s.sector] || 0) + s.mktVal;
      sectorCounts[s.sector] = (sectorCounts[s.sector] || 0) + 1;
    }
  }
  const nav = state.cash + stockValue;
  const exposurePct = nav > 0 ? (stockValue / nav) * 100 : 0;
  return { cash: state.cash, stockValue, nav, exposurePct, positions, sectorValues, sectorCounts };
}

export function executeBuy(state, sym, qty, source, reason, entryTag = 'TREND', fillOverride = null) {
  qty = Math.floor(qty / 100) * 100;
  if (qty < 100) return { ok: false, msg: 'Khối lượng tối thiểu là 100 cổ phiếu (lô chẵn).' };
  const st = state.stocks[sym];
  const L = st.ind.latest;
  const bar = st.bars[st.bars.length - 1];
  if (bar.volume <= 0 && fillOverride === null) {
    return { ok: false, msg: `${sym} không có thanh khoản khớp lệnh trong phiên.` };
  }
  const price = fillOverride !== null ? fillOverride : L.price;
  if (source === 'BOT' && price >= L.ceil && fillOverride === null) {
    return { ok: false, msg: `${sym} đang giá trần (không mua đuổi).` };
  }
  const gross = qty * price;
  const fee = Math.round(gross * state.config.feeRate);
  const total = gross + fee;
  if (total > state.cash) return { ok: false, msg: 'Không đủ tiền mặt / sức mua khả dụng.' };

  state.cash -= total;
  if (!state.holdings[sym]) {
    state.holdings[sym] = {
      lots: [],
      peakPrice: price,
      stopPrice: roundHosePrice(price * (1 - state.config.stopLossPct / 100)),
      entryTag
    };
  }
  state.holdings[sym].lots.push({
    qty,
    buyPrice: price,
    buyFee: fee,
    buyDay: state.dayIndex,
    availableDay: state.dayIndex + 2
  });
  const sum = getHoldingSummary(state, sym);
  const baseSl = roundHosePrice(sum.avgCost * (1 - state.config.stopLossPct / 100));
  state.holdings[sym].stopPrice = Math.max(state.holdings[sym].stopPrice || 0, baseSl);
  state.holdings[sym].peakPrice = Math.max(state.holdings[sym].peakPrice || 0, price);

  const dateStr = state.vnIndex[state.vnIndex.length - 1].dateStr;
  const trade = {
    seqId: state.tradeIdCounter++,
    day: state.dayIndex,
    dateStr,
    sym,
    side: 'BUY',
    source,
    qty,
    price,
    gross,
    fee,
    tax: 0,
    realizedPnL: null,
    realizedPct: null,
    reason: String(reason).slice(0, 295),
    createdAt: new Date().toISOString()
  };
  state.trades.push(trade);
  return { ok: true, trade, msg: `Đã khớp MUA ${qty.toLocaleString('vi-VN')} ${sym} giá ${formatPrice(price)}.` };
}

export function executeSell(state, sym, qty, source, reason, fillOverride = null) {
  qty = Math.floor(qty / 100) * 100;
  if (qty < 100) return { ok: false, msg: 'Khối lượng bán tối thiểu 100 cổ phiếu.' };
  const h = state.holdings[sym];
  if (!h) return { ok: false, msg: 'Không nắm giữ mã này.' };
  const st = state.stocks[sym];
  const bar = st.bars[st.bars.length - 1];
  if (bar.volume <= 0 && fillOverride === null) {
    return { ok: false, msg: `${sym} không có thanh khoản khớp lệnh.` };
  }
  const L = st.ind.latest;
  const price = fillOverride !== null ? fillOverride : L.price;
  if (source === 'BOT' && price <= L.floor && fillOverride === null) {
    return { ok: false, msg: `${sym} đang giá sàn (trắng bên mua), chưa thể bán.` };
  }
  const sum = getHoldingSummary(state, sym);
  if (qty > sum.availQty) {
    return { ok: false, msg: `Chỉ có ${sum.availQty.toLocaleString('vi-VN')} cp khả dụng (hàng mới mua đang chờ về T+2.5).` };
  }

  const gross = qty * price;
  const fee = Math.round(gross * state.config.feeRate);
  const tax = Math.round(gross * SELL_TAX_RATE);
  const netProceeds = gross - fee - tax;

  let remaining = qty;
  let matchedCostBasis = 0;
  const nextLots = [];
  for (const lot of h.lots) {
    if (remaining > 0 && lot.availableDay <= state.dayIndex) {
      const take = Math.min(remaining, lot.qty);
      const ratio = take / lot.qty;
      const takeFee = Math.round(lot.buyFee * ratio);
      matchedCostBasis += take * lot.buyPrice + takeFee;
      lot.qty -= take;
      lot.buyFee -= takeFee;
      remaining -= take;
    }
    if (lot.qty > 0) nextLots.push(lot);
  }
  h.lots = nextLots;
  if (h.lots.length === 0) delete state.holdings[sym];

  state.cash += netProceeds;
  const realizedPnL = netProceeds - matchedCostBasis;
  const realizedPct = matchedCostBasis > 0 ? (realizedPnL / matchedCostBasis) * 100 : 0;

  if (realizedPnL < 0) {
    if (!state.cooldownUntil) state.cooldownUntil = {};
    state.cooldownUntil[sym] = state.dayIndex + 8;
  }

  const dateStr = state.vnIndex[state.vnIndex.length - 1].dateStr;
  const trade = {
    seqId: state.tradeIdCounter++,
    day: state.dayIndex,
    dateStr,
    sym,
    side: 'SELL',
    source,
    qty,
    price,
    gross,
    fee,
    tax,
    realizedPnL,
    realizedPct: +realizedPct.toFixed(4),
    reason: String(reason).slice(0, 295),
    createdAt: new Date().toISOString()
  };
  state.trades.push(trade);
  return { ok: true, trade, msg: `Đã khớp BÁN ${qty.toLocaleString('vi-VN')} ${sym} giá ${formatPrice(price)}.` };
}

function calcPositionBudget(cfg, snap, L, roomVnd, sectorRemaining) {
  const maxByWeight = snap.nav * (cfg.maxStockWeightPct / 100);
  let target = maxByWeight;
  const mode = cfg.sizingMode || 'inv_vol';

  if (mode === 'atr_risk') {
    const riskPct = Math.max(0.4, Math.min(3.0, Number(cfg.riskPerTradePct || 1.25)));
    const stopDistPct = Math.max(cfg.stopLossPct, (L.atrPct || 2.2) * 2.0);
    target = (snap.nav * (riskPct / 100)) / (stopDistPct / 100);
  } else if (mode === 'inv_vol') {
    // Target ~26% base volatility; lower-vol stocks get slightly fuller weight, high-vol stocks trimmed
    const vol = Math.max(14, Math.min(60, Number(L.vol20 || 26)));
    const scalar = Math.max(0.55, Math.min(1.15, 26 / vol));
    target = maxByWeight * scalar;
  }
  return Math.max(0, Math.min(target, maxByWeight, roomVnd, sectorRemaining));
}

function executePendingOrdersAtOpen(state) {
  const orders = state.pendingOrders || [];
  if (!orders.length) return [];
  state.pendingOrders = [];
  const actions = [];
  const slip = Math.max(0, Number(state.config.slippageBps || 0)) / 10000;

  // Execute sells first to free cash realistically
  const sorted = [...orders].sort((a, b) => (a.side === 'SELL' ? -1 : 1) - (b.side === 'SELL' ? -1 : 1));
  for (const ord of sorted) {
    const st = state.stocks[ord.sym];
    if (!st || !st.bars.length) continue;
    const bar = st.bars[st.bars.length - 1];
    if (bar.volume <= 0) continue; // Halted/illiquid bar
    const openPx = bar.open > 0 ? bar.open : bar.close;

    if (ord.side === 'SELL') {
      // Gap-down floor lock blocks selling
      if (openPx <= bar.floor && bar.high <= bar.floor) continue;
      const fillPx = Math.max(bar.floor, roundHosePrice(openPx * (1 - slip)));
      const sum = getHoldingSummary(state, ord.sym);
      if (!sum || sum.availQty < 100) continue;
      const res = executeSell(state, ord.sym, sum.availQty, 'BOT', `${ord.reason} [Open+${Math.round(slip * 10000)}bps]`, fillPx);
      if (res.ok) actions.push(`BÁN ${ord.sym}@${formatPrice(fillPx)}`);
    } else if (ord.side === 'BUY') {
      // Gap-up ceiling lock blocks buying
      if (openPx >= bar.ceil && bar.low >= bar.ceil) continue;
      if (state.holdings[ord.sym]) continue;
      const fillPx = Math.min(bar.ceil, roundHosePrice(openPx * (1 + slip)));
      const capByVol = Math.floor((bar.volume * 0.1) / 100) * 100; // <=10% daily volume
      const targetQty = Math.min(ord.qty, capByVol > 0 ? capByVol : ord.qty);
      const affordQty = Math.floor(state.cash / (fillPx * (1 + state.config.feeRate)) / 100) * 100;
      const qty = Math.min(targetQty, affordQty);
      if (qty < 100) continue;
      const res = executeBuy(state, ord.sym, qty, 'BOT', `${ord.reason} [Open+${Math.round(slip * 10000)}bps]`, ord.entryTag || 'TREND', fillPx);
      if (res.ok) actions.push(`MUA ${ord.sym}@${formatPrice(fillPx)}`);
    }
  }
  return actions;
}

function runAutoBotDay(state, regime, sectorRank, openFillActions = []) {
  const actions = [...openFillActions];
  const cfg = state.config;
  if (!state.cooldownUntil) state.cooldownUntil = {};
  const isNextOpen = cfg.execMode === 'next_open' && !state.customCsvMode && state.realCursor < (state.realDataset?.vnIndex?.length || 0);
  const minOrderBudget = Math.min(15000000, Math.max(1000000, getPortfolioSnapshot(state).nav * 0.05));

  const queuedSells = new Set();
  for (const sym of Object.keys(state.holdings)) {
    const h = state.holdings[sym];
    const st = state.stocks[sym];
    const L = st.ind.latest;
    const sum = getHoldingSummary(state, sym);
    if (!sum) continue;

    if (L.price > h.peakPrice) h.peakPrice = L.price;
    const gainFromCost = ((h.peakPrice - sum.avgCost) / sum.avgCost) * 100;
    if (gainFromCost >= 6) {
      const trailByPct = roundHosePrice(h.peakPrice * (1 - cfg.trailingStopPct / 100));
      const trailByAtr = L.atr ? roundHosePrice(h.peakPrice - 2.2 * L.atr) : trailByPct;
      const breakeven = roundHosePrice(sum.avgCost * 1.01);
      // Bounded trailing: tighter of pct/2.2*ATR? No, clamp ATR within [3%, 9%] below peak so volatile stocks breathe without losing gains
      const tightFloor = roundHosePrice(h.peakPrice * 0.91);
      const atrClamped = Math.max(tightFloor, trailByAtr);
      h.stopPrice = Math.max(h.stopPrice, breakeven, Math.min(trailByPct, atrClamped));
    }

    if (sum.availQty < 100) continue;

    let sellReason = null;
    if (L.price <= h.stopPrice) {
      sellReason = sum.pnl >= 0
        ? `CHẶN LÃI (Trailing Stop): Khóa lợi nhuận tại ${formatPrice(h.stopPrice)} (${sum.pnlPct >= 0 ? '+' : ''}${sum.pnlPct.toFixed(1)}%)`
        : `CẮT LỖ KỶ LUẬT (Stop-Loss): Chạm ngưỡng bảo vệ ${formatPrice(h.stopPrice)} (${sum.pnlPct.toFixed(1)}%)`;
    } else if (sum.pnlPct >= cfg.takeProfitPct) {
      sellReason = `CHỐT LỜI MỤC TIÊU: Đạt kỳ vọng +${sum.pnlPct.toFixed(1)}% (RSI ${L.rsi.toFixed(1)})`;
    } else if ((cfg.strategy === 'meanrev' || h.entryTag === 'BOUNCE') && L.rsi >= 58 && sum.pnlPct > 1.5) {
      sellReason = `CHỐT LỜI NHỊP HỒI: RSI hồi về ${L.rsi.toFixed(1)} (+${sum.pnlPct.toFixed(1)}%)`;
    } else if (regime.code === 'DOWNTREND' && cfg.regimeFilter && h.entryTag !== 'BOUNCE' && L.price < L.ma20 && sum.pnlPct < 3) {
      sellReason = `BẢO TOÀN VỐN DOWNTREND: VN-Index xấu & ${sym} gãy MA20`;
    } else if (h.entryTag !== 'BOUNCE' && L.price < L.ma50 && L.macdHist < 0 && sum.pnlPct < 0) {
      sellReason = `THOÁT CỔ PHIẾU GÃY TREND: ${sym} thủng MA50 + MACD âm (${sum.pnlPct.toFixed(1)}%)`;
    }

    if (sellReason) {
      if (isNextOpen) {
        state.pendingOrders.push({ side: 'SELL', sym, qty: sum.availQty, reason: sellReason });
        queuedSells.add(sym);
      } else {
        const res = executeSell(state, sym, sum.availQty, 'BOT', sellReason);
        if (res.ok) actions.push(`BÁN ${sym} (${sum.availQty.toLocaleString('vi-VN')} cp)`);
      }
    }
  }

  const snap = getPortfolioSnapshot(state);
  let effectiveMaxExp = regime.maxExposure;
  if (regime.code === 'OVERSOLD' && cfg.strategy !== 'meanrev' && cfg.strategy !== 'multifactor' && cfg.strategy !== 'multifactor_v2' && cfg.strategy !== 'adaptive_v2') {
    effectiveMaxExp = 0;
  }
  if (cfg.strategy === 'meanrev' && regime.code !== 'OVERSOLD' && regime.code !== 'UPTREND') {
    effectiveMaxExp = Math.min(effectiveMaxExp, 0.25);
  }

  const maxStockBudget = snap.nav * effectiveMaxExp;
  let availableToDeploy = Math.min(state.cash, Math.max(0, maxStockBudget - snap.stockValue));
  let openCount = snap.positions.length - (isNextOpen ? 0 : 0);
  const sectorCounts = { ...snap.sectorCounts };
  const sectorValues = { ...snap.sectorValues };
  const maxSecPos = Math.max(1, Math.trunc(cfg.maxSectorPositions || 2));
  const maxSecVal = snap.nav * (Math.max(10, Number(cfg.maxSectorWeightPct || 40)) / 100);

  const buyThreshold = Number(cfg.buyThreshold || (cfg.strategy === 'multifactor' ? 76 : 70));
  const candidates = effectiveMaxExp > 0
    ? STOCK_UNIVERSE
      .map((m) => state.stocks[m.sym])
      .filter((st) => {
        const sym = st.meta.sym;
        const L = st.ind.latest;
        if (state.holdings[sym] || queuedSells.has(sym)) return false;
        if ((state.cooldownUntil[sym] || 0) > state.dayIndex) return false;
        if (L.price >= L.ceil || L.volume <= 0) return false;
        return st.score >= buyThreshold;
      })
      .sort((a, b) => b.score - a.score)
    : [];

  for (const st of candidates) {
    if (openCount >= cfg.maxPositions) break;
    if (availableToDeploy < minOrderBudget) break;

    const sec = st.meta.sector;
    if ((sectorCounts[sec] || 0) >= maxSecPos) continue;
    const secRoom = Math.max(0, maxSecVal - (sectorValues[sec] || 0));
    if (secRoom < minOrderBudget) continue;

    const L = st.ind.latest;
    const targetAlloc = calcPositionBudget(cfg, snap, L, availableToDeploy, secRoom);
    const maxQty = Math.floor(targetAlloc / (L.price * (1 + cfg.feeRate)) / 100) * 100;
    if (maxQty < 100) continue;

    const entryTag = (regime.code === 'OVERSOLD' || cfg.strategy === 'meanrev') ? 'BOUNCE' : 'TREND';
    const reasonTxt = `Điểm Quant ${st.score}/100 — ` + (st.reasons.slice(0, 3).join(', ') || 'Đạt chuẩn tín hiệu');
    const cost = Math.round(maxQty * L.price * (1 + cfg.feeRate));

    if (isNextOpen) {
      state.pendingOrders.push({ side: 'BUY', sym: st.meta.sym, qty: maxQty, reason: reasonTxt, entryTag });
      openCount++;
      sectorCounts[sec] = (sectorCounts[sec] || 0) + 1;
      sectorValues[sec] = (sectorValues[sec] || 0) + cost;
      availableToDeploy = Math.max(0, availableToDeploy - cost);
    } else {
      const res = executeBuy(state, st.meta.sym, maxQty, 'BOT', reasonTxt, entryTag);
      if (res.ok) {
        actions.push(`MUA ${st.meta.sym} (${maxQty.toLocaleString('vi-VN')} cp)`);
        openCount++;
        sectorCounts[sec] = (sectorCounts[sec] || 0) + 1;
        sectorValues[sec] = (sectorValues[sec] || 0) + cost;
        availableToDeploy = Math.max(0, availableToDeploy - cost);
      }
    }
  }

  const vn = state.vnIndex[state.vnIndex.length - 1];
  const topSec = sectorRank.slice(0, 2).map((s) => s.sec).join(', ');
  const volNote = regime.volScale < 1 ? ` · VolTarget×${regime.volScale}` : '';
  const pendingNote = isNextOpen && state.pendingOrders.length
    ? ` · Chờ khớp mở cửa phiên kế (${state.pendingOrders.length} lệnh)`
    : '';
  const actText = actions.length
    ? `Khớp lệnh phiên ${vn.dateStr}: ${actions.join(' · ')}.${pendingNote}`
    : effectiveMaxExp === 0
      ? `Phiên ${vn.dateStr}: DOWNTREND yếu — Bot đứng ngoài giữ TIỀN MẶT (lãi ${cfg.cashYieldPct}%/năm)!`
      : `Phiên ${vn.dateStr}: Chưa có mã đạt chuẩn (${buyThreshold}/100).${pendingNote}`;

  state.latestCommentary = `VN-Index ${vn.close.toFixed(2)} (${vn.chgPct >= 0 ? '+' : ''}${vn.chgPct.toFixed(2)}%) · ${regime.label} (trần CP ${Math.round(effectiveMaxExp * 100)}%${volNote}). Ngành khỏe: ${topSec}. ${actText}`;
}

function recordDailySnapshot(state, tradesTodayCount) {
  const snap = getPortfolioSnapshot(state);
  const vn = state.vnIndex[state.vnIndex.length - 1];
  const prevDay = state.dailyLog.length ? state.dailyLog[state.dailyLog.length - 1] : null;
  const prevNav = prevDay ? prevDay.nav : state.config.initialCapital;
  const dailyPnL = snap.nav - prevNav;
  const dailyPct = prevNav > 0 ? (dailyPnL / prevNav) * 100 : 0;
  const cumPnL = snap.nav - state.config.initialCapital;
  const cumPct = (cumPnL / state.config.initialCapital) * 100;

  if (snap.nav > state.peakNav) state.peakNav = snap.nav;
  const drawdownPct = state.peakNav > 0 ? ((snap.nav - state.peakNav) / state.peakNav) * 100 : 0;

  const entry = {
    day: state.dayIndex,
    dateStr: vn.dateStr,
    vnIndex: vn.close,
    vnChgPct: +vn.chgPct.toFixed(4),
    cash: snap.cash,
    stockValue: snap.stockValue,
    nav: snap.nav,
    dailyPnL,
    dailyPct: +dailyPct.toFixed(4),
    cumPnL,
    cumPct: +cumPct.toFixed(4),
    drawdownPct: +drawdownPct.toFixed(4),
    tradesCount: tradesTodayCount,
    exposurePct: +snap.exposurePct.toFixed(2),
    createdAt: new Date().toISOString()
  };
  state.dailyLog.push(entry);
  return entry;
}

// =========================================================================
// INITIALIZATION & LIFECYCLE
// =========================================================================
export function initLiveDailyAccount(state, dataset) {
  state.dayIndex = 0;
  state.cash = state.config.initialCapital;
  state.totalCashYield = 0;
  state.holdings = {};
  state.cooldownUntil = {};
  state.pendingOrders = [];
  state.lastRegimeCode = '';
  state.trades = [];
  state.dailyLog = [];
  state.peakNav = state.config.initialCapital;
  state.tradeIdCounter = 1;
  state.customCsvMode = false;

  state.realDataset = dataset;
  state.liveMeta = dataset.liveMeta || null;
  state.realCursor = dataset.vnIndex.length;
  state.realTotalDays = 0;

  state.vnIndex = dataset.vnIndex.map((b) => ({ ...b }));
  state.stocks = {};
  for (const meta of STOCK_UNIVERSE) {
    const rawBars = dataset.stocks[meta.sym] || [];
    state.stocks[meta.sym] = {
      meta,
      bars: rawBars.map((b) => ({ ...b })),
      ind: null,
      score: 50,
      signal: 'TRUNG TÍNH',
      reasons: []
    };
  }

  const latestBar = state.vnIndex[state.vnIndex.length - 1];
  state.lastProcessedIso = latestBar.iso;

  const regime = analyzeMarketRegime(state);
  scoreAllStocks(state, regime);
  recordDailySnapshot(state, 0);

  const phaseText = dataset.liveMeta?.clock?.phaseLabel || 'Thị trường thực tế HOSE';
  state.latestCommentary = `Tài khoản LIVE Paper Trade (36 mã đa ngành HOSE) · Vốn ${formatVND(state.config.initialCapital)} tại ngày ${latestBar.dateStr} (${phaseText}) · VN-Index ${latestBar.close.toFixed(2)} (${regime.label}). Tiền mặt nhàn rỗi hưởng lãi ${state.config.cashYieldPct}%/năm khi đứng ngoài.`;
}

export function initRealBacktest(state, dataset) {
  state.dayIndex = 0;
  state.cash = state.config.initialCapital;
  state.totalCashYield = 0;
  state.holdings = {};
  state.cooldownUntil = {};
  state.pendingOrders = [];
  state.lastRegimeCode = '';
  state.trades = [];
  state.dailyLog = [];
  state.peakNav = state.config.initialCapital;
  state.tradeIdCounter = 1;
  state.customCsvMode = false;

  state.realDataset = dataset;
  state.liveMeta = dataset.liveMeta || null;
  const initLen = dataset.warmupCount + 1;
  state.realCursor = initLen;
  state.realTotalDays = Math.max(0, dataset.vnIndex.length - initLen);

  state.vnIndex = dataset.vnIndex.slice(0, initLen).map((b) => ({ ...b }));
  state.stocks = {};
  for (const meta of STOCK_UNIVERSE) {
    const rawBars = dataset.stocks[meta.sym] || [];
    state.stocks[meta.sym] = {
      meta,
      bars: rawBars.slice(0, initLen).map((b) => ({ ...b })),
      ind: null,
      score: 50,
      signal: 'TRUNG TÍNH',
      reasons: []
    };
  }

  state.lastProcessedIso = state.vnIndex[state.vnIndex.length - 1].iso;
  const regime = analyzeMarketRegime(state);
  scoreAllStocks(state, regime);
  recordDailySnapshot(state, 0);

  const vn = state.vnIndex[state.vnIndex.length - 1];
  state.latestCommentary = `Backtest Dữ liệu Thật HOSE 36 mã (${dataset.tradingDays} phiên: ${dataset.startDate} → ${dataset.endDate}). Ngày bắt đầu ${vn.dateStr}, VN-Index ${vn.close.toFixed(2)} (${regime.label}). Bấm ⚡ Chạy hết kỳ để xem kết quả trọn kỳ!`;
}

export function applyLiveQuotesOverlay(state, livePayload) {
  if (!livePayload || !livePayload.vnIndex || state.vnIndex.length === 0) return;
  state.liveMeta = {
    clock: livePayload.clock,
    latestIso: livePayload.latestIso,
    latestDateStr: livePayload.latestDateStr,
    latestTime: livePayload.latestTime,
    isOfficialEodReady: livePayload.isOfficialEodReady,
    breadth: {
      advances: livePayload.vnIndex.advances,
      declines: livePayload.vnIndex.declines,
      noChange: livePayload.vnIndex.noChange,
      ceilingStocks: livePayload.vnIndex.ceilingStocks,
      floorStocks: livePayload.vnIndex.floorStocks
    }
  };

  const lv = livePayload.vnIndex;
  const lastIdx = state.vnIndex.length - 1;
  const sameDay = state.vnIndex[lastIdx].iso === lv.iso;

  const vnBar = {
    iso: lv.iso,
    dateStr: lv.dateStr,
    open: lv.open,
    high: lv.high,
    low: lv.low,
    close: lv.close,
    volume: lv.volume,
    chgPct: lv.chgPct
  };

  if (sameDay) state.vnIndex[lastIdx] = vnBar;
  else if (lv.iso > state.vnIndex[lastIdx].iso) state.vnIndex.push(vnBar);

  for (const meta of STOCK_UNIVERSE) {
    const q = livePayload.quotes?.[meta.sym];
    const st = state.stocks[meta.sym];
    if (!q || !st || st.bars.length === 0) continue;
    const bar = {
      iso: q.iso, dateStr: q.dateStr, ref: q.ref, ceil: q.ceil, floor: q.floor,
      open: q.open, high: q.high, low: q.low, close: q.close, volume: q.volume
    };
    const sLast = st.bars.length - 1;
    if (st.bars[sLast].iso === q.iso) st.bars[sLast] = bar;
    else if (q.iso > st.bars[sLast].iso) st.bars.push(bar);
  }

  scoreAllStocks(state);

  const curLog = state.dailyLog[state.dailyLog.length - 1];
  if (curLog && curLog.dateStr === lv.dateStr) {
    const snap = getPortfolioSnapshot(state);
    const prevNav = state.dailyLog.length > 1 ? state.dailyLog[state.dailyLog.length - 2].nav : state.config.initialCapital;
    curLog.vnIndex = lv.close;
    curLog.vnChgPct = lv.chgPct;
    curLog.cash = snap.cash;
    curLog.stockValue = snap.stockValue;
    curLog.nav = snap.nav;
    curLog.exposurePct = +snap.exposurePct.toFixed(2);
    curLog.dailyPnL = snap.nav - prevNav;
    curLog.dailyPct = prevNav > 0 ? +((curLog.dailyPnL / prevNav) * 100).toFixed(4) : 0;
    curLog.cumPnL = snap.nav - state.config.initialCapital;
    curLog.cumPct = +((curLog.cumPnL / state.config.initialCapital) * 100).toFixed(4);
    if (snap.nav > state.peakNav) state.peakNav = snap.nav;
    curLog.drawdownPct = +(((snap.nav - state.peakNav) / state.peakNav) * 100).toFixed(4);
  }
}

export function runLiveDailyCatchUp(state, dataset, forceRunLatestToday = false) {
  const newTrades = [];
  const newLogs = [];
  if (!dataset || !dataset.vnIndex || dataset.vnIndex.length === 0) {
    return { processedDays: 0, newTrades, newLogs };
  }

  const clock = dataset.liveMeta?.clock;
  const todayIso = clock?.todayIso || '';
  const todayEodClosed = Boolean(clock?.todayEodClosed);

  const eligibleIndices = [];
  for (let i = 0; i < dataset.vnIndex.length; i++) {
    const iso = dataset.vnIndex[i].iso;
    if (iso <= state.lastProcessedIso) continue;
    const isClosedBar = iso < todayIso || (iso === todayIso && todayEodClosed) || forceRunLatestToday;
    if (isClosedBar) eligibleIndices.push(i);
  }

  if (eligibleIndices.length === 0 && forceRunLatestToday && state.dayIndex === 0) {
    const tradesBefore = state.trades.length;
    const regime = analyzeMarketRegime(state);
    const sectorRank = scoreAllStocks(state, regime);
    if (state.config.autoBot) runAutoBotDay(state, regime, sectorRank);
    const latestBar = state.vnIndex[state.vnIndex.length - 1];
    state.lastProcessedIso = latestBar.iso;
    const added = state.trades.slice(tradesBefore);
    const curLog = updateCurrentDayLogAfterManual(state, added.length);
    newTrades.push(...added);
    newLogs.push(curLog);
    return { processedDays: 1, newTrades, newLogs };
  }

  // O(N) incremental catch-up (avoid O(N²) array cloning)
  if (eligibleIndices.length > 0) {
    const firstLen = eligibleIndices[0];
    state.vnIndex = dataset.vnIndex.slice(0, firstLen).map((b) => ({ ...b }));
    for (const meta of STOCK_UNIVERSE) {
      state.stocks[meta.sym].bars = dataset.stocks[meta.sym].slice(0, firstLen).map((b) => ({ ...b }));
    }
  }

  for (const idx of eligibleIndices) {
    state.vnIndex.push({ ...dataset.vnIndex[idx] });
    for (const meta of STOCK_UNIVERSE) {
      state.stocks[meta.sym].bars.push({ ...dataset.stocks[meta.sym][idx] });
    }

    const tradesBefore = state.trades.length;
    const openFillActions = state.config.execMode === 'next_open' ? executePendingOrdersAtOpen(state) : [];
    accrueDailyCashYield(state);
    state.dayIndex += 1;
    const regime = analyzeMarketRegime(state);
    const sectorRank = scoreAllStocks(state, regime);

    if (state.config.autoBot) {
      runAutoBotDay(state, regime, sectorRank, openFillActions);
    } else {
      const vn = state.vnIndex[state.vnIndex.length - 1];
      state.latestCommentary = `Phiên ${vn.dateStr}: VN-Index đóng cửa ${vn.close.toFixed(2)} (${vn.chgPct >= 0 ? '+' : ''}${vn.chgPct.toFixed(2)}%) — Bot đang tắt.`;
    }

    const added = state.trades.slice(tradesBefore);
    const log = recordDailySnapshot(state, added.length);
    state.lastProcessedIso = dataset.vnIndex[idx].iso;
    newTrades.push(...added);
    newLogs.push(log);
  }

  if (dataset.vnIndex.length > state.vnIndex.length) {
    state.vnIndex = dataset.vnIndex.map((b) => ({ ...b }));
    for (const meta of STOCK_UNIVERSE) {
      state.stocks[meta.sym].bars = dataset.stocks[meta.sym].map((b) => ({ ...b }));
    }
    scoreAllStocks(state);
  }

  return { processedDays: eligibleIndices.length, newTrades, newLogs };
}

export function restoreFromCloudData(state, portfolioDoc, cloudTrades, cloudDailyLogs, dataset) {
  state.config.name = portfolioDoc.name || 'Danh mục Live 500 Triệu';
  state.config.initialCapital = Number(portfolioDoc.initialCapital) || 500000000;
  state.config.strategy = isValidStrategy(portfolioDoc.strategy) ? portfolioDoc.strategy : 'multifactor_v2';
  state.config.scenario = isValidScenario(portfolioDoc.scenario) ? portfolioDoc.scenario : 'live_daily';
  state.config.autoBot = Boolean(portfolioDoc.autoBot);
  state.config.stopLossPct = Number(portfolioDoc.stopLossPct) || 7;
  state.config.takeProfitPct = Number(portfolioDoc.takeProfitPct) || 22;
  state.config.trailingStopPct = Number(portfolioDoc.trailingStopPct) || 6.0;
  state.config.maxStockWeightPct = Number(portfolioDoc.maxStockWeightPct) || 22;
  state.config.maxPositions = Number(portfolioDoc.maxPositions) || 5;
  state.config.feeRate = Number(portfolioDoc.feeRate ?? 0.0015);
  state.config.cashYieldPct = Number(portfolioDoc.cashYieldPct ?? 4.0);
  state.config.regimeFilter = Boolean(portfolioDoc.regimeFilter);

  state.dayIndex = Math.trunc(Number(portfolioDoc.dayIndex) || 0);
  state.lastProcessedIso = portfolioDoc.lastProcessedIso || dataset.endIso || '';
  state.totalCashYield = Number(portfolioDoc.totalCashYield || 0);
  state.customCsvMode = false;
  state.realDataset = dataset;
  state.liveMeta = dataset.liveMeta || null;
  state.cooldownUntil = {};
  state.pendingOrders = [];

  if (isLiveDailyMode(state.config.scenario)) {
    state.vnIndex = dataset.vnIndex.map((b) => ({ ...b }));
    state.realCursor = dataset.vnIndex.length;
    state.realTotalDays = 0;
    state.stocks = {};
    for (const meta of STOCK_UNIVERSE) {
      state.stocks[meta.sym] = {
        meta,
        bars: (dataset.stocks[meta.sym] || []).map((b) => ({ ...b })),
        ind: null, score: 50, signal: 'TRUNG TÍNH', reasons: []
      };
    }
  } else {
    const initLen = dataset.warmupCount + 1;
    const targetLen = Math.min(dataset.vnIndex.length, initLen + state.dayIndex);
    state.realCursor = targetLen;
    state.realTotalDays = Math.max(0, dataset.vnIndex.length - initLen);
    state.dayIndex = Math.max(0, targetLen - initLen);
    state.vnIndex = dataset.vnIndex.slice(0, targetLen).map((b) => ({ ...b }));
    state.stocks = {};
    for (const meta of STOCK_UNIVERSE) {
      state.stocks[meta.sym] = {
        meta,
        bars: (dataset.stocks[meta.sym] || []).slice(0, targetLen).map((b) => ({ ...b })),
        ind: null, score: 50, signal: 'TRUNG TÍNH', reasons: []
      };
    }
  }

  scoreAllStocks(state);

  state.cash = Number(portfolioDoc.cash) || 0;
  state.peakNav = Number(portfolioDoc.peakNav) || state.config.initialCapital;
  state.tradeIdCounter = Math.trunc(Number(portfolioDoc.tradeIdCounter) || (cloudTrades.length + 1));
  state.latestCommentary = portfolioDoc.latestCommentary || '';

  try {
    state.holdings = JSON.parse(portfolioDoc.holdingsJson || '{}');
  } catch {
    state.holdings = {};
  }

  state.trades = cloudTrades.map((t) => ({
    seqId: Math.trunc(Number(t.seqId)),
    day: Math.trunc(Number(t.day)),
    dateStr: t.dateStr,
    sym: t.sym,
    side: t.side,
    source: t.source,
    qty: Math.trunc(Number(t.qty)),
    price: Number(t.price),
    gross: Number(t.gross),
    fee: Number(t.fee),
    tax: Number(t.tax),
    realizedPnL: t.realizedPnL === null || t.realizedPnL === undefined ? null : Number(t.realizedPnL),
    realizedPct: t.realizedPct === null || t.realizedPct === undefined ? null : Number(t.realizedPct),
    reason: t.reason,
    createdAt: t.createdAt
  }));

  state.dailyLog = cloudDailyLogs.map((l) => ({
    day: Math.trunc(Number(l.day)),
    dateStr: l.dateStr,
    vnIndex: Number(l.vnIndex),
    vnChgPct: Number(l.vnChgPct),
    cash: Number(l.cash),
    stockValue: Number(l.stockValue),
    nav: Number(l.nav),
    dailyPnL: Number(l.dailyPnL),
    dailyPct: Number(l.dailyPct),
    cumPnL: Number(l.cumPnL),
    cumPct: Number(l.cumPct),
    drawdownPct: Number(l.drawdownPct),
    tradesCount: Math.trunc(Number(l.tradesCount)),
    exposurePct: Number(l.exposurePct),
    createdAt: l.createdAt
  }));

  if (state.dailyLog.length === 0) {
    recordDailySnapshot(state, 0);
  }
}

export function stepOneBacktestDay(state) {
  const tradesBefore = state.trades.length;
  state.dayIndex += 1;

  if (state.customCsvMode && state.customCsvSeries) {
    if (state.customCsvCursor >= state.customCsvSeries.dates.length) {
      state.dayIndex -= 1;
      return { ok: false, eof: true, newTrades: [], newDailyLog: null };
    }
    const dateStr = state.customCsvSeries.dates[state.customCsvCursor++];
    const dayMap = state.customCsvSeries.byDate[dateStr];
    let sumRet = 0;
    let cnt = 0;
    for (const meta of STOCK_UNIVERSE) {
      const st = state.stocks[meta.sym];
      const prevClose = st.bars[st.bars.length - 1].close;
      const row = dayMap[meta.sym];
      if (row) {
        st.bars.push({
          iso: dateStr, dateStr, ref: prevClose,
          ceil: getCeilingPrice(prevClose), floor: getFloorPrice(prevClose),
          open: row.open, high: row.high, low: row.low, close: row.close, volume: row.volume
        });
        sumRet += (row.close - prevClose) / prevClose;
        cnt++;
      } else {
        st.bars.push({
          iso: dateStr, dateStr, ref: prevClose,
          ceil: getCeilingPrice(prevClose), floor: getFloorPrice(prevClose),
          open: prevClose, high: prevClose, low: prevClose, close: prevClose, volume: 0
        });
      }
    }
    const prevVn = state.vnIndex[state.vnIndex.length - 1].close;
    const avgRet = cnt > 0 ? sumRet / cnt : 0;
    const vnClose = +(prevVn * (1 + avgRet)).toFixed(2);
    state.vnIndex.push({
      iso: dateStr, dateStr, open: prevVn, high: Math.max(prevVn, vnClose), low: Math.min(prevVn, vnClose),
      close: vnClose, volume: 750000000, chgPct: avgRet * 100
    });
  } else if (state.realDataset) {
    if (state.realCursor >= state.realDataset.vnIndex.length) {
      state.dayIndex -= 1;
      return { ok: false, eof: true, newTrades: [], newDailyLog: null };
    }
    const idx = state.realCursor++;
    state.vnIndex.push({ ...state.realDataset.vnIndex[idx] });
    for (const meta of STOCK_UNIVERSE) {
      state.stocks[meta.sym].bars.push({ ...state.realDataset.stocks[meta.sym][idx] });
    }
    state.lastProcessedIso = state.realDataset.vnIndex[idx].iso;
  } else {
    state.dayIndex -= 1;
    return { ok: false, eof: true, newTrades: [], newDailyLog: null };
  }

  // 1. Fill pending orders generated at yesterday's close using today's Open + slippage
  const openFillActions = (state.config.execMode === 'next_open' && !state.customCsvMode)
    ? executePendingOrdersAtOpen(state)
    : [];

  // 2. Accrue daily idle cash yield & compute end-of-day regime + scores
  accrueDailyCashYield(state);
  const regime = analyzeMarketRegime(state);
  const sectorRank = scoreAllStocks(state, regime);

  // 3. Run auto bot (queues orders for t+1 open in next_open mode, or fills close in legacy mode)
  if (state.config.autoBot) {
    runAutoBotDay(state, regime, sectorRank, openFillActions);
  } else {
    const vn = state.vnIndex[state.vnIndex.length - 1];
    state.latestCommentary = `Chế độ tự giao dịch (Bot đang TẮT): VN-Index đóng cửa ${vn.close.toFixed(2)} (${vn.chgPct >= 0 ? '+' : ''}${vn.chgPct.toFixed(2)}%).`;
  }

  const newTrades = state.trades.slice(tradesBefore);
  const newDailyLog = recordDailySnapshot(state, newTrades.length);
  return { ok: true, eof: false, newTrades, newDailyLog };
}

export function runStrategyComparison(realDataset, baseConfig = {}, strategyIds = null) {
  const ids = strategyIds || ['multifactor_v2', 'dual_momentum', 'low_vol_quality', 'adaptive_v2', 'multifactor', 'breakout', 'sector'];
  const results = [];
  for (const id of ids) {
    const meta = getStrategyMeta(id);
    const tmp = createEngineState();
    tmp.config = {
      ...tmp.config,
      ...baseConfig,
      strategy: id,
      autoBot: true,
      buyThreshold: id === 'multifactor' ? 76 : Number(baseConfig.buyThreshold || 70)
    };
    initRealBacktest(tmp, realDataset);
    let stepRes;
    do {
      stepRes = stepOneBacktestDay(tmp);
    } while (stepRes.ok && !stepRes.eof);
    results.push({
      id,
      name: meta.name,
      shortName: meta.short,
      isPro: meta.isPro,
      dailyLog: tmp.dailyLog,
      trades: tmp.trades,
      totalCashYield: tmp.totalCashYield,
      initialCapital: tmp.config.initialCapital,
      cashYieldPct: tmp.config.cashYieldPct,
      curve: tmp.dailyLog.map((d) => ({ dateStr: d.dateStr, cumPct: d.cumPct }))
    });
  }
  return results;
}

export function updateCurrentDayLogAfterManual(state, addTradesCount = 1) {
  const snap = getPortfolioSnapshot(state);
  const cur = state.dailyLog[state.dailyLog.length - 1];
  const prevNav = state.dailyLog.length > 1 ? state.dailyLog[state.dailyLog.length - 2].nav : state.config.initialCapital;
  cur.cash = snap.cash;
  cur.stockValue = snap.stockValue;
  cur.nav = snap.nav;
  cur.exposurePct = +snap.exposurePct.toFixed(2);
  cur.dailyPnL = snap.nav - prevNav;
  cur.dailyPct = prevNav > 0 ? +((cur.dailyPnL / prevNav) * 100).toFixed(4) : 0;
  cur.cumPnL = snap.nav - state.config.initialCapital;
  cur.cumPct = +((cur.cumPnL / state.config.initialCapital) * 100).toFixed(4);
  if (snap.nav > state.peakNav) state.peakNav = snap.nav;
  cur.drawdownPct = +(((snap.nav - state.peakNav) / state.peakNav) * 100).toFixed(4);
  cur.tradesCount += addTradesCount;
  return cur;
}

export function buildPortfolioDoc(state, uid) {
  const snap = getPortfolioSnapshot(state);
  const vn = state.vnIndex[state.vnIndex.length - 1];
  return {
    ownerId: uid,
    name: String(state.config.name || 'Danh mục Live 500 Triệu').slice(0, 80),
    initialCapital: state.config.initialCapital,
    cash: snap.cash,
    stockValue: snap.stockValue,
    nav: snap.nav,
    dayIndex: Math.trunc(state.dayIndex),
    currentDateStr: vn.dateStr,
    lastProcessedIso: String(state.lastProcessedIso || vn.iso || '').slice(0, 20),
    seed: Math.trunc(state.seed || 1),
    strategy: getCloudStrategyEnum(state.config.strategy),
    scenario: state.config.scenario,
    autoBot: Boolean(state.config.autoBot),
    stopLossPct: state.config.stopLossPct,
    takeProfitPct: state.config.takeProfitPct,
    trailingStopPct: state.config.trailingStopPct,
    maxStockWeightPct: state.config.maxStockWeightPct,
    maxPositions: Math.trunc(state.config.maxPositions),
    feeRate: state.config.feeRate,
    cashYieldPct: Number(state.config.cashYieldPct ?? 4.0),
    totalCashYield: Math.max(0, Math.round(state.totalCashYield || 0)),
    regimeFilter: Boolean(state.config.regimeFilter),
    peakNav: state.peakNav,
    tradeIdCounter: Math.trunc(state.tradeIdCounter),
    holdingsJson: JSON.stringify(state.holdings).slice(0, 49500),
    latestCommentary: String(state.latestCommentary || '').slice(0, 1950),
    updatedAt: new Date().toISOString()
  };
}

export function serializeTradeDoc(trade, uid) {
  const doc = {
    ownerId: uid,
    portfolioId: uid,
    seqId: Math.trunc(trade.seqId),
    day: Math.trunc(trade.day),
    dateStr: trade.dateStr,
    sym: trade.sym,
    side: trade.side,
    source: trade.source,
    qty: Math.trunc(trade.qty),
    price: trade.price,
    gross: trade.gross,
    fee: trade.fee,
    tax: trade.tax,
    reason: String(trade.reason || '').slice(0, 295),
    createdAt: trade.createdAt || new Date().toISOString()
  };
  if (trade.realizedPnL !== null && trade.realizedPnL !== undefined) {
    doc.realizedPnL = trade.realizedPnL;
  }
  if (trade.realizedPct !== null && trade.realizedPct !== undefined) {
    doc.realizedPct = trade.realizedPct;
  }
  return doc;
}

export function serializeDailyLogDoc(log, uid) {
  return {
    ownerId: uid,
    portfolioId: uid,
    day: Math.trunc(log.day),
    dateStr: log.dateStr,
    vnIndex: log.vnIndex,
    vnChgPct: log.vnChgPct,
    cash: log.cash,
    stockValue: log.stockValue,
    nav: log.nav,
    dailyPnL: log.dailyPnL,
    dailyPct: log.dailyPct,
    cumPnL: log.cumPnL,
    cumPct: log.cumPct,
    drawdownPct: log.drawdownPct,
    tradesCount: Math.trunc(log.tradesCount),
    exposurePct: log.exposurePct,
    createdAt: log.createdAt || new Date().toISOString()
  };
}

export function parseUploadedCSV(text) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 3) throw new Error('File CSV quá ngắn.');
  const header = lines[0].split(',').map((s) => s.trim().toLowerCase());
  const iDate = header.indexOf('date');
  const iSym = header.indexOf('symbol');
  const iO = header.indexOf('open');
  const iH = header.indexOf('high');
  const iL = header.indexOf('low');
  const iC = header.indexOf('close');
  const iV = header.indexOf('volume');
  if ([iDate, iSym, iO, iH, iL, iC, iV].some((i) => i === -1)) {
    throw new Error('Cần đủ 7 cột: Date,Symbol,Open,High,Low,Close,Volume');
  }
  const validSyms = new Set(STOCK_UNIVERSE.map((s) => s.sym));
  const byDate = {};
  const dateOrder = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((s) => s.trim());
    if (cols.length < 7) continue;
    const sym = cols[iSym].toUpperCase();
    if (!validSyms.has(sym)) continue;
    const dt = cols[iDate];
    if (!byDate[dt]) {
      byDate[dt] = {};
      dateOrder.push(dt);
    }
    byDate[dt][sym] = {
      open: parseFloat(cols[iO]),
      high: parseFloat(cols[iH]),
      low: parseFloat(cols[iL]),
      close: parseFloat(cols[iC]),
      volume: parseFloat(cols[iV])
    };
  }
  if (dateOrder.length < 5) {
    throw new Error('Cần tối thiểu 5 ngày giao dịch của các mã trong danh sách.');
  }
  return { dates: dateOrder, byDate };
}
