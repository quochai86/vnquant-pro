import {
  STOCK_UNIVERSE,
  SELL_TAX_RATE,
  calcSMA,
  calcRSI,
  formatVND,
  formatShortVND,
  formatPrice
} from './engine.js';

export { STOCK_UNIVERSE, SELL_TAX_RATE, formatVND, formatShortVND, formatPrice };

export function addTradingDaysIso(iso, tradingDays = 2) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  let added = 0;
  while (added < tradingDays) {
    dt.setUTCDate(dt.getUTCDate() + 1);
    const dow = dt.getUTCDay();
    if (dow !== 0 && dow !== 6) added += 1;
  }
  return dt.toISOString().slice(0, 10);
}

export function isLotAvailable(lot, todayIso, strictTPlus) {
  if (!strictTPlus) return true;
  if (!lot.availIso || !todayIso) return true;
  return lot.availIso <= todayIso;
}

export function createIntradayState() {
  return {
    config: {
      name: 'Tài khoản LIVE Trong Ngày (500tr)',
      initialCapital: 500000000,
      autoBot: true,
      scanIntervalSec: 30,
      stopLossPct: 4.5,
      takeProfitPct: 12,
      trailingStopPct: 3.5,
      maxStockWeightPct: 22,
      maxPositions: 5,
      minBuyScore: 66,
      feeRate: 0.0015,
      cashYieldPct: 4.0,
      strictTPlus: true,
      allowAfterHoursTest: false,
      regimeFilter: true
    },
    cash: 500000000,
    peakNav: 500000000,
    totalCashYield: 0,
    lastYieldIso: '',
    tradeIdCounter: 1,
    snapshotCounter: 1,
    holdings: [],
    trades: [],
    snapshots: [],
    radarLogs: [],
    tradedToday: {},
    stopLossCooldown: {},
    dailyContext: {},
    vnDailyContext: { ma20: 0, ma50: 0, trend: 'SIDEWAYS', label: 'Đang tải xu hướng ngày...' },
    liveQuotes: {},
    liveVnIndex: null,
    liveClock: null,
    liveProvider: '',
    liveSource: '',
    scores: {},
    regime: { code: 'SIDEWAYS', label: 'Đang phân tích...', maxExp: 0.45, intradayBreadth: 50, vnChgPct: 0 },
    latestCommentary: 'Đang kết nối sổ lệnh thực tế sàn HOSE (36 mã)...'
  };
}

export function applyHistoryContext(state, historyDataset) {
  const vnBars = historyDataset?.vnIndex || [];
  if (vnBars.length >= 25) {
    const closes = vnBars.map((b) => b.close);
    const ma20Arr = calcSMA(closes, 20);
    const ma50Arr = calcSMA(closes, 50);
    const last = closes[closes.length - 1];
    const ma20 = ma20Arr[ma20Arr.length - 1] || last;
    const ma50 = ma50Arr[ma50Arr.length - 1] || ma20;
    let trend = 'SIDEWAYS';
    let label = 'Xu hướng ngày: SIDEWAYS (Giằng co)';
    if (last > ma20 && ma20 > ma50) {
      trend = 'UPTREND';
      label = 'Xu hướng ngày: UPTREND (Tăng bền)';
    } else if (last < ma20 && last < ma50) {
      trend = 'DOWNTREND';
      label = 'Xu hướng ngày: DOWNTREND (Phòng thủ)';
    }
    state.vnDailyContext = { ma20, ma50, lastClose: last, trend, label };
  }

  const stocks = historyDataset?.stocks || {};
  for (const meta of STOCK_UNIVERSE) {
    const bars = stocks[meta.sym] || [];
    if (bars.length < 22) continue;
    const tail = bars.slice(-80);
    const closes = tail.map((b) => b.close);
    const vols = tail.map((b) => b.volume || 0);
    const ma20Arr = calcSMA(closes, 20);
    const ma50Arr = calcSMA(closes, 50);
    const rsiArr = calcRSI(closes, 14);
    const lastClose = closes[closes.length - 1];
    const prev20 = closes[Math.max(0, closes.length - 21)] || lastClose;
    const avgVol20 = vols.slice(-20).reduce((a, b) => a + b, 0) / Math.min(20, vols.length);

    state.dailyContext[meta.sym] = {
      ma20: ma20Arr[ma20Arr.length - 1] || lastClose,
      ma50: ma50Arr[ma50Arr.length - 1] || lastClose,
      rsi14: rsiArr[rsiArr.length - 1] || 50,
      ret20: prev20 > 0 ? ((lastClose - prev20) / prev20) * 100 : 0,
      avgVol20: Math.round(avgVol20)
    };
  }
}

export function applyIntradayFeed(state, payload) {
  if (!payload || !payload.quotes) return;
  state.liveQuotes = payload.quotes;
  state.liveVnIndex = payload.vnIndex || state.liveVnIndex;
  state.liveClock = payload.clock || state.liveClock;
  state.liveProvider = payload.provider || '';
  state.liveSource = payload.source || '';

  // Update peak prices for trailing stop tracking in real time
  for (const lot of state.holdings) {
    const q = state.liveQuotes[lot.sym];
    if (q && q.lastPrice > (lot.peakPrice || lot.buyPrice)) {
      lot.peakPrice = q.lastPrice;
    }
  }

  evaluateIntradayMarket(state);
}

export function saveIntradayExtras(accountKey, state) {
  try {
    const key = `vnquant_pro_extras_live_${accountKey || 'guest'}`;
    localStorage.setItem(key, JSON.stringify({
      stopLossCooldown: state.stopLossCooldown || {},
      tradedToday: state.tradedToday || {}
    }));
  } catch { /* ignore */ }
}

export function loadIntradayExtras(accountKey, state) {
  try {
    const key = `vnquant_pro_extras_live_${accountKey || 'guest'}`;
    const raw = localStorage.getItem(key);
    if (!raw) return;
    const p = JSON.parse(raw);
    if (p.stopLossCooldown && typeof p.stopLossCooldown === 'object') state.stopLossCooldown = p.stopLossCooldown;
    if (p.tradedToday && typeof p.tradedToday === 'object') state.tradedToday = p.tradedToday;
  } catch { /* ignore */ }
}

function getElapsedTradingFraction(clock) {
  // HOSE continuous session: 09:15-11:30 (135m) + 13:00-14:45 (105m) = 240m
  const vnTime = clock?.vnTime || '';
  if (!vnTime || !/^\d{2}:\d{2}/.test(vnTime)) return 1.0;
  if (!clock?.isTradingLive) return 1.0;
  const [hh, mm] = vnTime.split(':').map(Number);
  const mins = hh * 60 + mm;
  let elapsed = 240;
  if (mins < 9 * 60 + 15) elapsed = 20;
  else if (mins < 11 * 60 + 30) elapsed = mins - (9 * 60 + 15);
  else if (mins < 13 * 60) elapsed = 135;
  else if (mins < 14 * 60 + 45) elapsed = 135 + (mins - 13 * 60);
  return Math.max(0.12, Math.min(1.0, elapsed / 240));
}

export function calcBookFillPrice(q, side, qty) {
  if (!q) return { fillPrice: 0, slippageBps: 0, depthOk: true };
  const refPx = side === 'BUY'
    ? (q.ask1Vol > 0 && q.ask1 > 0 ? q.ask1 : q.lastPrice)
    : (q.bid1Vol > 0 && q.bid1 > 0 ? q.bid1 : q.lastPrice);
  const levels = side === 'BUY'
    ? [
      { p: q.ask1, v: q.ask1Vol },
      { p: q.ask2, v: q.ask2Vol },
      { p: q.ask3, v: q.ask3Vol }
    ]
    : [
      { p: q.bid1, v: q.bid1Vol },
      { p: q.bid2, v: q.bid2Vol },
      { p: q.bid3, v: q.bid3Vol }
    ];
  const validLevels = levels.filter((lv) => lv.p > 0 && lv.v > 0);
  if (!validLevels.length) {
    return { fillPrice: refPx, slippageBps: 0, depthOk: true };
  }
  let rem = qty;
  let totalCost = 0;
  let filled = 0;
  for (const lv of validLevels) {
    const take = Math.min(rem, lv.v);
    totalCost += take * lv.p;
    filled += take;
    rem -= take;
    if (rem <= 0) break;
  }
  // Remainder beyond level 3 slips 1 tick conservatively
  if (rem > 0) {
    const lastLv = validLevels[validLevels.length - 1];
    const slipTick = lastLv.p < 10000 ? 10 : lastLv.p < 50000 ? 50 : 100;
    const estPx = side === 'BUY' ? Math.min(q.ceil || lastLv.p, lastLv.p + slipTick) : Math.max(q.floor || lastLv.p, lastLv.p - slipTick);
    totalCost += rem * estPx;
    filled += rem;
  }
  const fillPrice = filled > 0 ? Math.round(totalCost / filled) : refPx;
  const slippageBps = refPx > 0 ? Math.round((Math.abs(fillPrice - refPx) / refPx) * 10000) : 0;
  return { fillPrice, slippageBps, depthOk: rem === 0 };
}

export function evaluateIntradayMarket(state) {
  const vn = state.liveVnIndex;
  const vnChgPct = Number(vn?.chgPct || 0);
  const adv = Number(vn?.advances || 0);
  const dec = Number(vn?.declines || 0);

  let up36 = 0;
  let down36 = 0;
  let flat36 = 0;
  for (const meta of STOCK_UNIVERSE) {
    const q = state.liveQuotes[meta.sym];
    if (!q) continue;
    if (q.chgPct > 0.05) up36 += 1;
    else if (q.chgPct < -0.05) down36 += 1;
    else flat36 += 1;
  }

  const intradayBreadth = (adv + dec) > 20
    ? +((adv / (adv + dec)) * 100).toFixed(1)
    : (up36 + down36 >= 10
      ? +((up36 / (up36 + down36)) * 100).toFixed(1)
      : +(((up36 + flat36 * 0.5) / Math.max(1, up36 + down36 + flat36)) * 100).toFixed(1));

  const dailyTrend = state.vnDailyContext?.trend || 'SIDEWAYS';
  let code = dailyTrend;
  let maxExp = 0.45;
  let label = 'SIDEWAYS (Chọn lọc kỹ)';

  if (!state.config.regimeFilter) {
    maxExp = 0.85;
    label = `${dailyTrend} (Đã tắt bộ lọc thị trường)`;
  } else if (dailyTrend === 'DOWNTREND') {
    if (vnChgPct >= 1.1 && intradayBreadth >= 62) {
      code = 'REBOUND';
      maxExp = 0.25;
      label = 'HỒI KỸ THUẬT (Thăm dò 25%)';
    } else {
      code = 'DOWNTREND';
      maxExp = 0;
      label = 'DOWNTREND (Giữ tiền mặt 100%)';
    }
  } else if (vnChgPct <= -1.0 || intradayBreadth < 34) {
    code = 'INTRADAY_SELLOFF';
    maxExp = 0;
    label = 'ÁP LỰC BÁN MẠNH TRONG PHIÊN (Ngừng mua mới)';
  } else if (dailyTrend === 'UPTREND' && vnChgPct >= -0.35 && intradayBreadth >= 46) {
    code = 'UPTREND';
    maxExp = 0.85;
    label = 'UPTREND KHỎE (Trần CP 85%)';
  } else {
    code = 'SIDEWAYS';
    maxExp = 0.45;
    label = 'GIẰNG CO TRONG PHIÊN (Trần CP 45%)';
  }

  state.regime = { code, label, maxExp, intradayBreadth, vnChgPct, up36, down36 };

  // Time-normalized volume fraction (prevents penalizing morning entries)
  const elapsedFrac = getElapsedTradingFraction(state.liveClock);

  // Score all 36 tickers combining Daily Technicals + Real-Time Order Book
  const scores = {};
  for (const meta of STOCK_UNIVERSE) {
    const q = state.liveQuotes[meta.sym];
    if (!q) continue;
    const ctx = state.dailyContext[meta.sym] || { ma20: q.ref, ma50: q.ref, rsi14: 50, ret20: 0, avgVol20: 1000000 };

    // 1. Daily trend & structure (0..30) — Trend-First (no harsh RSI>70 penalty in uptrend!)
    let dailyScore = 10;
    const strongUp = q.lastPrice > ctx.ma20 && ctx.ma20 >= ctx.ma50;
    if (q.lastPrice > ctx.ma20) dailyScore += 8;
    else dailyScore -= 4;
    if (ctx.ma20 >= ctx.ma50) dailyScore += 5;
    if (ctx.rsi14 >= 45 && ctx.rsi14 <= 72) dailyScore += 5;
    else if (ctx.rsi14 > 72 && strongUp) dailyScore += 3;
    else if (ctx.rsi14 > 74 && !strongUp) dailyScore -= 6;
    if (ctx.ret20 > 1.5) dailyScore += 4;
    else if (ctx.ret20 < -5) dailyScore -= 5;
    dailyScore = Math.max(0, Math.min(30, dailyScore));

    // 2. Intraday VWAP & Momentum (0..25)
    let intraScore = 10;
    if (q.vwap > 0 && q.lastPrice >= q.vwap) intraScore += 7;
    else if (q.vwap > 0 && q.lastPrice < q.vwap * 0.994) intraScore -= 5;

    if (q.chgPct >= 0.6 && q.chgPct <= 4.5) intraScore += 8;
    else if (q.chgPct > 0 && q.chgPct < 0.6) intraScore += 3;
    else if (q.chgPct > 5.2) intraScore -= 7;
    else if (q.chgPct <= -1.2) intraScore -= 8;
    intraScore = Math.max(0, Math.min(25, intraScore));

    // 3. Order Book Imbalance OBI (0..25)
    const hasBook = (q.totalBidVol + q.totalAskVol) > 0;
    let obiScore = 12.5;
    if (hasBook) {
      if (q.obi >= 68) obiScore = 25;
      else if (q.obi >= 58) obiScore = 20;
      else if (q.obi >= 50) obiScore = 14;
      else if (q.obi >= 40) obiScore = 8;
      else obiScore = 2;
    }

    // 4. Projected Intraday Liquidity & Foreign Flow (0..20)
    let flowScore = 10;
    const rawVolRatio = ctx.avgVol20 > 0 ? q.volume / ctx.avgVol20 : 0;
    const projVolRatio = rawVolRatio / elapsedFrac;
    if (projVolRatio >= 1.25) flowScore += 5;
    else if (projVolRatio >= 0.85) flowScore += 2;
    else if (projVolRatio < 0.45 && elapsedFrac >= 0.35) flowScore -= 2;
    if (q.foreignNetVol > 20000) flowScore += 5;
    else if (q.foreignNetVol > 0) flowScore += 2;
    else if (q.foreignNetVol < -80000) flowScore -= 6;
    flowScore = Math.max(0, Math.min(20, flowScore));

    const total = Math.round(Math.max(0, Math.min(100, dailyScore + intraScore + obiScore + flowScore)));

    // Market Context Tag (inspired by tw-trading-dashboard: tailwind / neutral / headwind)
    const rsIntra = +(q.chgPct - vnChgPct).toFixed(2);
    const aboveVwap = q.vwap > 0 ? q.lastPrice >= q.vwap : q.chgPct >= 0;
    let contextTag = 'NEUTRAL';
    if (vnChgPct >= 0.1 && rsIntra >= 0.3 && aboveVwap) contextTag = 'TAILWIND';
    else if (vnChgPct <= -0.35 || (!aboveVwap && rsIntra < -0.5)) contextTag = 'HEADWIND';

    let signal = 'TRÁNH';
    let signalTone = 'muted';
    if (q.isCeilingLocked) {
      signal = 'KHÓA TRẦN';
      signalTone = 'ceil';
    } else if (q.isFloorLocked) {
      signal = 'KHÓA SÀN';
      signalTone = 'floor';
    } else if (
      total >= state.config.minBuyScore &&
      maxExp > 0 &&
      q.chgPct >= -0.5 &&
      q.chgPct <= 5.0 &&
      (!hasBook || q.obi >= 52)
    ) {
      signal = 'MUA NGAY';
      signalTone = 'up';
    } else if (total >= 54) {
      signal = 'THEO DÕI';
      signalTone = 'warn';
    }

    scores[meta.sym] = {
      sym: meta.sym,
      sector: meta.sector,
      name: meta.name,
      score: total,
      dailyScore,
      intraScore,
      obiScore,
      flowScore,
      volRatio: +projVolRatio.toFixed(2),
      rawVolRatio: +rawVolRatio.toFixed(2),
      rsIntra,
      contextTag,
      signal,
      signalTone,
      ctx
    };
  }
  state.scores = scores;
}

export function getIntradayHoldingSummary(state, sym) {
  const todayIso = state.liveVnIndex?.iso || state.liveClock?.todayIso || '';
  const lots = state.holdings.filter((h) => h.sym === sym);
  if (!lots.length) return null;
  let totalQty = 0;
  let availQty = 0;
  let totalCost = 0;
  let peakPrice = 0;
  let earliestAvailIso = '';
  for (const l of lots) {
    totalQty += l.qty;
    const lotFee = l.buyFee !== undefined ? Number(l.buyFee) : Math.round(l.qty * l.buyPrice * state.config.feeRate);
    totalCost += l.qty * l.buyPrice + lotFee;
    if (isLotAvailable(l, todayIso, state.config.strictTPlus)) {
      availQty += l.qty;
    } else if (!earliestAvailIso || l.availIso < earliestAvailIso) {
      earliestAvailIso = l.availIso;
    }
    if ((l.peakPrice || l.buyPrice) > peakPrice) peakPrice = l.peakPrice || l.buyPrice;
  }
  const avgPrice = totalCost / totalQty;
  const q = state.liveQuotes[sym];
  const curPrice = q ? q.lastPrice : avgPrice;
  const marketVal = curPrice * totalQty;
  const unrealizedPnL = marketVal - totalCost;
  const unrealizedPct = totalCost > 0 ? (unrealizedPnL / totalCost) * 100 : 0;
  return {
    sym,
    totalQty,
    availQty,
    pendingQty: totalQty - availQty,
    earliestAvailIso,
    avgPrice,
    curPrice,
    peakPrice: Math.max(peakPrice, curPrice),
    totalCost,
    marketVal,
    unrealizedPnL,
    unrealizedPct
  };
}

export function getIntradaySnapshot(state) {
  let stockValue = 0;
  const bySym = new Set(state.holdings.map((h) => h.sym));
  for (const sym of bySym) {
    const s = getIntradayHoldingSummary(state, sym);
    if (s) stockValue += s.marketVal;
  }
  const nav = Math.round(state.cash + stockValue);
  if (nav > state.peakNav) state.peakNav = nav;
  const cumPnL = nav - state.config.initialCapital;
  const cumPct = state.config.initialCapital > 0 ? (cumPnL / state.config.initialCapital) * 100 : 0;
  const exposurePct = nav > 0 ? (stockValue / nav) * 100 : 0;
  const drawdownPct = state.peakNav > 0 ? ((nav - state.peakNav) / state.peakNav) * 100 : 0;
  return {
    cash: Math.round(state.cash),
    stockValue: Math.round(stockValue),
    nav,
    cumPnL: Math.round(cumPnL),
    cumPct,
    exposurePct,
    drawdownPct,
    positionsCount: bySym.size
  };
}

export function executeIntradayBuy(state, sym, qty, source, reason) {
  const q = state.liveQuotes[sym];
  if (!q) return { ok: false, msg: `Không có dữ liệu giá live cho ${sym}.` };
  if (q.isCeilingLocked) return { ok: false, msg: `${sym} đang khóa trần (trắng bên bán), không thể khớp mua.` };

  const lotQty = Math.floor(qty / 100) * 100;
  if (lotQty < 100) return { ok: false, msg: 'Khối lượng mua HOSE tối thiểu 100 cổ phiếu.' };

  // Depth-aware VWAP fill walking Ask 1–3
  const { fillPrice, slippageBps } = calcBookFillPrice(q, 'BUY', lotQty);
  const gross = fillPrice * lotQty;
  const fee = Math.round(gross * state.config.feeRate);
  const totalOut = gross + fee;
  if (totalOut > state.cash) {
    return { ok: false, msg: `Không đủ tiền mặt (cần ${formatVND(totalOut)}, có ${formatVND(state.cash)}).` };
  }

  const todayIso = state.liveVnIndex?.iso || state.liveClock?.todayIso || new Date().toISOString().slice(0, 10);
  const dateStr = state.liveVnIndex?.dateStr || state.liveClock?.todayVN || todayIso;
  const timeStr = state.liveClock?.vnTime || new Date().toTimeString().slice(0, 8);
  const availIso = addTradingDaysIso(todayIso, 2);

  state.cash -= totalOut;
  state.holdings.push({
    sym,
    qty: lotQty,
    buyPrice: fillPrice,
    buyFee: fee,
    boughtIso: todayIso,
    boughtTime: timeStr,
    availIso,
    peakPrice: fillPrice,
    entryTag: source === 'BOT' ? 'INTRADAY_BOT' : 'MANUAL'
  });

  state.tradedToday[sym] = todayIso;

  const trade = {
    seqId: state.tradeIdCounter++,
    iso: todayIso,
    dateStr,
    timeStr,
    sym,
    side: 'BUY',
    source,
    qty: lotQty,
    price: fillPrice,
    gross,
    fee,
    tax: 0,
    realizedPnL: null,
    realizedPct: null,
    reason: slippageBps > 0 ? `${reason} [trượt giá ${slippageBps}bps]`.slice(0, 300) : reason,
    createdAt: new Date().toISOString()
  };
  state.trades.push(trade);
  return {
    ok: true,
    trade,
    msg: `Khớp MUA ${lotQty.toLocaleString('vi-VN')} ${sym} @ ${formatPrice(fillPrice)} (VWAP sổ lệnh · ${timeStr}).`
  };
}

export function executeIntradaySell(state, sym, qty, source, reason) {
  const q = state.liveQuotes[sym];
  if (!q) return { ok: false, msg: `Không có dữ liệu giá live cho ${sym}.` };
  if (q.isFloorLocked) return { ok: false, msg: `${sym} đang khóa sàn (trắng bên mua), không thể khớp bán.` };

  const summary = getIntradayHoldingSummary(state, sym);
  if (!summary || summary.availQty < 100) {
    return {
      ok: false,
      msg: summary && summary.pendingQty > 0
        ? `${sym} đang chờ về T+2.5 (khả dụng ngày ${summary.earliestAvailIso}).`
        : `Không có cổ phiếu ${sym} khả dụng để bán.`
    };
  }

  const lotQty = Math.min(summary.availQty, Math.floor(qty / 100) * 100);
  if (lotQty < 100) return { ok: false, msg: 'Khối lượng bán tối thiểu 100 cổ phiếu.' };

  // Depth-aware VWAP fill walking Bid 1–3
  const { fillPrice, slippageBps } = calcBookFillPrice(q, 'SELL', lotQty);
  const todayIso = state.liveVnIndex?.iso || state.liveClock?.todayIso || new Date().toISOString().slice(0, 10);
  const dateStr = state.liveVnIndex?.dateStr || state.liveClock?.todayVN || todayIso;
  const timeStr = state.liveClock?.vnTime || new Date().toTimeString().slice(0, 8);

  let remaining = lotQty;
  let costBasis = 0;
  const nextHoldings = [];
  for (const lot of state.holdings) {
    if (lot.sym === sym && remaining > 0 && isLotAvailable(lot, todayIso, state.config.strictTPlus)) {
      const take = Math.min(lot.qty, remaining);
      const ratio = take / lot.qty;
      const storedFee = lot.buyFee !== undefined ? Number(lot.buyFee) : Math.round(lot.qty * lot.buyPrice * state.config.feeRate);
      const takeFee = Math.round(storedFee * ratio);
      costBasis += take * lot.buyPrice + takeFee;
      remaining -= take;
      if (lot.qty - take > 0) {
        nextHoldings.push({ ...lot, qty: lot.qty - take, buyFee: Math.max(0, storedFee - takeFee) });
      }
    } else {
      nextHoldings.push(lot);
    }
  }
  state.holdings = nextHoldings;

  const gross = fillPrice * lotQty;
  const fee = Math.round(gross * state.config.feeRate);
  const tax = Math.round(gross * SELL_TAX_RATE);
  const netIn = gross - fee - tax;
  state.cash += netIn;

  const realizedPnL = Math.round(netIn - costBasis);
  const realizedPct = costBasis > 0 ? +((realizedPnL / costBasis) * 100).toFixed(2) : 0;

  if (realizedPnL < 0) {
    state.stopLossCooldown[sym] = addTradingDaysIso(todayIso, 3);
  }
  state.tradedToday[sym] = todayIso;

  const trade = {
    seqId: state.tradeIdCounter++,
    iso: todayIso,
    dateStr,
    timeStr,
    sym,
    side: 'SELL',
    source,
    qty: lotQty,
    price: fillPrice,
    gross,
    fee,
    tax,
    realizedPnL,
    realizedPct,
    reason: slippageBps > 0 ? `${reason} [trượt giá ${slippageBps}bps]`.slice(0, 300) : reason,
    createdAt: new Date().toISOString()
  };
  state.trades.push(trade);
  return {
    ok: true,
    trade,
    msg: `Khớp BÁN ${lotQty.toLocaleString('vi-VN')} ${sym} @ ${formatPrice(fillPrice)} (VWAP Mua 1–3 · ${realizedPnL >= 0 ? '+' : ''}${formatVND(realizedPnL)}).`
  };
}

export function accrueIntradayDailyCashYield(state) {
  const todayIso = state.liveVnIndex?.iso || state.liveClock?.todayIso || '';
  if (!todayIso) return 0;
  if (!state.lastYieldIso) {
    state.lastYieldIso = todayIso;
    return 0;
  }
  if (todayIso <= state.lastYieldIso) return 0;
  const rate = Number(state.config.cashYieldPct) || 0;
  state.lastYieldIso = todayIso;
  if (rate <= 0 || state.cash <= 0) return 0;
  const interest = Math.round(state.cash * ((rate / 100) / 250));
  if (interest > 0) {
    state.cash += interest;
    state.totalCashYield = Math.round((state.totalCashYield || 0) + interest);
  }
  return interest;
}

export function recordIntradaySnapshot(state, tradesJustExecuted = 0) {
  const snap = getIntradaySnapshot(state);
  const vn = state.liveVnIndex;
  const todayIso = vn?.iso || state.liveClock?.todayIso || new Date().toISOString().slice(0, 10);
  const dateStr = vn?.dateStr || state.liveClock?.todayVN || todayIso;
  const timeStr = state.liveClock?.vnTime || new Date().toTimeString().slice(0, 8);

  const row = {
    seq: state.snapshotCounter++,
    iso: todayIso,
    dateStr,
    timeStr,
    vnIndex: Number(vn?.close || 0),
    vnChgPct: Number(vn?.chgPct || 0),
    cash: snap.cash,
    stockValue: snap.stockValue,
    nav: snap.nav,
    cumPnL: snap.cumPnL,
    cumPct: +snap.cumPct.toFixed(2),
    exposurePct: +snap.exposurePct.toFixed(1),
    tradesCount: tradesJustExecuted,
    createdAt: new Date().toISOString()
  };
  state.snapshots.push(row);
  if (state.snapshots.length > 400) {
    state.snapshots = state.snapshots.slice(-400);
  }
  return row;
}

export function pushRadarLog(state, level, message) {
  const timeStr = state.liveClock?.vnTime || new Date().toTimeString().slice(0, 8);
  const dateStr = state.liveClock?.todayVN || '';
  state.radarLogs.unshift({ timeStr, dateStr, level, message });
  if (state.radarLogs.length > 80) state.radarLogs.length = 80;
}

export function runIntradayBotCycle(state, forceManualScan = false) {
  const cfg = state.config;
  const clock = state.liveClock;
  const todayIso = state.liveVnIndex?.iso || clock?.todayIso || new Date().toISOString().slice(0, 10);
  const newTrades = [];

  if (!forceManualScan && !cfg.autoBot) {
    return { ran: false, newTrades, note: 'Auto-Bot đang tắt.' };
  }

  const canTradeNow = Boolean(clock?.isTradingLive) || Boolean(cfg.allowAfterHoursTest);
  if (!canTradeNow) {
    const phaseLabel = clock?.phaseLabel || 'Ngoài giờ giao dịch HOSE';
    state.latestCommentary = `⏸ ${phaseLabel} — Bot tạm nghỉ chờ phiên khớp lệnh HOSE (9:00–11:30 & 13:00–14:45). Bật "Cho phép test ngoài giờ" trong Cấu Hình nếu muốn chạy thử ngay.`;
    if (forceManualScan) {
      pushRadarLog(state, 'muted', `Bỏ qua quét lệnh vì đang ${phaseLabel}.`);
    }
    return { ran: false, newTrades, note: state.latestCommentary };
  }

  const yieldAdded = accrueIntradayDailyCashYield(state);
  if (yieldAdded > 0) {
    pushRadarLog(state, 'up', `Cộng lãi tiền mặt nhàn rỗi phiên mới: +${formatVND(yieldAdded)} (${cfg.cashYieldPct}%/năm).`);
  }

  evaluateIntradayMarket(state);
  const actions = [];

  // 1. INTRADAY RISK EXIT CHECK FOR AVAILABLE HOLDINGS (with breakeven floor)
  const heldSyms = [...new Set(state.holdings.map((h) => h.sym))];
  for (const sym of heldSyms) {
    const sum = getIntradayHoldingSummary(state, sym);
    const q = state.liveQuotes[sym];
    if (!sum || !q || sum.availQty < 100 || q.isFloorLocked) continue;

    const pnlPct = sum.unrealizedPct;
    const dropFromPeak = sum.peakPrice > 0 ? ((sum.peakPrice - q.lastPrice) / sum.peakPrice) * 100 : 0;
    const breakevenFloor = sum.avgPrice * 1.005;

    let sellReason = null;
    if (pnlPct <= -cfg.stopLossPct) {
      sellReason = `Cắt lỗ Intraday tự động (${pnlPct.toFixed(1)}% ≤ -${cfg.stopLossPct}%)`;
    } else if (pnlPct >= cfg.takeProfitPct) {
      sellReason = `Chốt lời Intraday mục tiêu (+${pnlPct.toFixed(1)}% ≥ +${cfg.takeProfitPct}%)`;
    } else if (sum.peakPrice >= sum.avgPrice * 1.05 && (dropFromPeak >= cfg.trailingStopPct || q.lastPrice <= breakevenFloor)) {
      sellReason = `Trailing Stop Intraday (bảo toàn lãi, giảm ${dropFromPeak.toFixed(1)}% từ đỉnh ${formatPrice(sum.peakPrice)})`;
    } else if (q.chgPct <= -2.8 && q.obi < 35 && q.lastPrice < (state.dailyContext[sym]?.ma20 || 0)) {
      sellReason = `Xả mạnh trong phiên (${q.chgPct.toFixed(1)}%, OBI ${q.obi}%, gãy MA20)`;
    }

    if (sellReason) {
      const res = executeIntradaySell(state, sym, sum.availQty, 'BOT', sellReason);
      if (res.ok) {
        newTrades.push(res.trade);
        actions.push(`BÁN ${sym} @${formatPrice(res.trade.price)}`);
        pushRadarLog(state, 'down', `BOT BÁN ${res.trade.qty.toLocaleString('vi-VN')} ${sym} @ ${formatPrice(res.trade.price)} — ${sellReason}`);
      }
    }
  }

  // 2. INTRADAY ENTRY SCAN (with Sector Cap max 2 stocks/sector + dynamic min order)
  const snapNow = getIntradaySnapshot(state);
  const maxExp = state.regime.maxExp;
  const minRoomVnd = Math.min(15000000, Math.max(1000000, snapNow.nav * 0.05));
  const sectorMap = Object.fromEntries(STOCK_UNIVERSE.map((m) => [m.sym, m.sector]));
  const sectorCounts = {};
  for (const s of new Set(state.holdings.map((h) => h.sym))) {
    const sec = sectorMap[s];
    if (sec) sectorCounts[sec] = (sectorCounts[sec] || 0) + 1;
  }

  if (maxExp > 0 && snapNow.exposurePct / 100 < maxExp - 0.04 && snapNow.positionsCount < cfg.maxPositions) {
    const heldSet = new Set(state.holdings.map((h) => h.sym));
    const candidates = Object.values(state.scores)
      .filter((sc) => {
        const q = state.liveQuotes[sc.sym];
        if (!q || q.isCeilingLocked) return false;
        if (heldSet.has(sc.sym)) return false;
        if (state.tradedToday[sc.sym] === todayIso) return false;
        if (state.stopLossCooldown[sc.sym] && todayIso < state.stopLossCooldown[sc.sym]) return false;
        if (sc.score < cfg.minBuyScore) return false;
        if (q.chgPct > 5.0 || q.chgPct < -0.5) return false;
        const hasBook = (q.totalBidVol + q.totalAskVol) > 0;
        if (hasBook && q.obi < 52) return false;
        return true;
      })
      .sort((a, b) => b.score - a.score);

    for (const c of candidates) {
      const curSnap = getIntradaySnapshot(state);
      if (curSnap.positionsCount >= cfg.maxPositions) break;
      if ((sectorCounts[c.sector] || 0) >= 2) continue;
      const roomVnd = Math.max(0, curSnap.nav * maxExp - curSnap.stockValue);
      if (roomVnd < minRoomVnd) break;

      const q = state.liveQuotes[c.sym];
      const fillPrice = q.ask1Vol > 0 && q.ask1 > 0 ? q.ask1 : q.lastPrice;
      const targetVnd = Math.min(curSnap.nav * (cfg.maxStockWeightPct / 100), roomVnd, state.cash * 0.96);
      const qty = Math.floor(targetVnd / (fillPrice * (1 + cfg.feeRate)) / 100) * 100;
      if (qty < 100) continue;

      const reason = `Điểm ${c.score}/100 · ${c.contextTag} · OBI ${q.obi}% · ${q.chgPct >= 0 ? '+' : ''}${q.chgPct.toFixed(2)}%`;
      const res = executeIntradayBuy(state, c.sym, qty, 'BOT', reason);
      if (res.ok) {
        newTrades.push(res.trade);
        sectorCounts[c.sector] = (sectorCounts[c.sector] || 0) + 1;
        actions.push(`MUA ${c.sym} @${formatPrice(res.trade.price)}`);
        pushRadarLog(state, 'up', `BOT MUA ${res.trade.qty.toLocaleString('vi-VN')} ${c.sym} @ ${formatPrice(res.trade.price)} — ${reason}`);
      }
      if (newTrades.filter((t) => t.side === 'BUY').length >= 2) break;
    }
  }

  const vn = state.liveVnIndex;
  const topCand = Object.values(state.scores).sort((a, b) => b.score - a.score).slice(0, 3)
    .map((x) => `${x.sym}(${x.score})`).join(', ');

  if (actions.length > 0) {
    state.latestCommentary = `⚡ Bot vừa khớp lệnh LIVE: ${actions.join(' · ')} | VN-Index ${vn?.close?.toFixed(2) || '--'} (${(vn?.chgPct || 0) >= 0 ? '+' : ''}${(vn?.chgPct || 0).toFixed(2)}%) · ${state.regime.label}.`;
  } else if (maxExp === 0) {
    state.latestCommentary = `🛡 ${state.regime.label} (VN-Index ${(vn?.chgPct || 0) >= 0 ? '+' : ''}${(vn?.chgPct || 0).toFixed(2)}%, độ rộng tăng ${state.regime.intradayBreadth}%) — Bot giữ tiền mặt an toàn, không mua đuổi.`;
    pushRadarLog(state, 'muted', `Quét LIVE: ${state.regime.label} — đứng ngoài bảo toàn vốn (Top điểm: ${topCand}).`);
  } else {
    state.latestCommentary = `📡 Đang quét 36 mã LIVE · Top điểm: ${topCand}. Chưa có mã mới vượt chuẩn (${cfg.minBuyScore}/100 & OBI ≥ 52%).`;
    pushRadarLog(state, 'info', `Quét LIVE xong — Top ứng viên: ${topCand} (chưa đạt ngưỡng ${cfg.minBuyScore}/100 hoặc đã đủ vị thế/trần ngành).`);
  }

  return { ran: true, newTrades, note: state.latestCommentary };
}

export function buildIntradayPortfolioDoc(state, uid) {
  const snap = getIntradaySnapshot(state);
  const cfg = state.config;
  return {
    ownerId: uid,
    name: String(cfg.name || 'Tài khoản LIVE Trong Ngày').slice(0, 80),
    initialCapital: Math.round(cfg.initialCapital),
    cash: snap.cash,
    stockValue: snap.stockValue,
    nav: snap.nav,
    peakNav: Math.round(state.peakNav),
    totalCashYield: Math.max(0, Math.round(state.totalCashYield || 0)),
    lastYieldIso: String(state.lastYieldIso || '').slice(0, 20),
    autoBot: Boolean(cfg.autoBot),
    scanIntervalSec: Math.trunc(cfg.scanIntervalSec),
    stopLossPct: Number(cfg.stopLossPct),
    takeProfitPct: Number(cfg.takeProfitPct),
    trailingStopPct: Number(cfg.trailingStopPct),
    maxStockWeightPct: Number(cfg.maxStockWeightPct),
    maxPositions: Math.trunc(cfg.maxPositions),
    minBuyScore: Math.trunc(cfg.minBuyScore),
    feeRate: Number(cfg.feeRate),
    cashYieldPct: Number(cfg.cashYieldPct),
    strictTPlus: Boolean(cfg.strictTPlus),
    allowAfterHoursTest: Boolean(cfg.allowAfterHoursTest),
    regimeFilter: Boolean(cfg.regimeFilter),
    tradeIdCounter: Math.trunc(state.tradeIdCounter),
    snapshotCounter: Math.trunc(state.snapshotCounter),
    holdingsJson: JSON.stringify(state.holdings).slice(0, 49500),
    latestCommentary: String(state.latestCommentary || '').slice(0, 2000),
    updatedAt: new Date().toISOString()
  };
}

export function serializeIntradayTradeDoc(trade, uid) {
  const doc = {
    ownerId: uid,
    portfolioId: uid,
    seqId: Math.trunc(trade.seqId),
    iso: String(trade.iso || '').slice(0, 20),
    dateStr: String(trade.dateStr || '').slice(0, 20),
    timeStr: String(trade.timeStr || '').slice(0, 20),
    sym: String(trade.sym),
    side: trade.side,
    source: trade.source,
    qty: Math.trunc(trade.qty),
    price: Number(trade.price),
    gross: Number(trade.gross),
    fee: Number(trade.fee),
    tax: Number(trade.tax),
    reason: String(trade.reason || 'Khớp lệnh live').slice(0, 300),
    createdAt: trade.createdAt || new Date().toISOString()
  };
  if (trade.realizedPnL !== null && trade.realizedPnL !== undefined) {
    doc.realizedPnL = Number(trade.realizedPnL);
  }
  if (trade.realizedPct !== null && trade.realizedPct !== undefined) {
    doc.realizedPct = Number(trade.realizedPct);
  }
  return doc;
}

export function serializeIntradaySnapshotDoc(row, uid) {
  return {
    ownerId: uid,
    portfolioId: uid,
    seq: Math.trunc(row.seq),
    iso: String(row.iso || '').slice(0, 20),
    dateStr: String(row.dateStr || '').slice(0, 20),
    timeStr: String(row.timeStr || '').slice(0, 20),
    vnIndex: Number(row.vnIndex || 0),
    vnChgPct: Number(row.vnChgPct || 0),
    cash: Number(row.cash),
    stockValue: Number(row.stockValue),
    nav: Number(row.nav),
    cumPnL: Number(row.cumPnL),
    cumPct: Number(row.cumPct),
    exposurePct: Number(row.exposurePct),
    tradesCount: Math.trunc(row.tradesCount || 0),
    createdAt: row.createdAt || new Date().toISOString()
  };
}

export function restoreIntradayFromCloud(state, cloud) {
  if (!cloud || !cloud.portfolio) return false;
  const p = cloud.portfolio;
  state.config.name = p.name || state.config.name;
  state.config.initialCapital = Number(p.initialCapital) || 500000000;
  state.config.autoBot = Boolean(p.autoBot);
  state.config.scanIntervalSec = Math.trunc(Number(p.scanIntervalSec) || 30);
  state.config.stopLossPct = Number(p.stopLossPct) || 4.5;
  state.config.takeProfitPct = Number(p.takeProfitPct) || 12;
  state.config.trailingStopPct = Number(p.trailingStopPct) || 3.5;
  state.config.maxStockWeightPct = Number(p.maxStockWeightPct) || 22;
  state.config.maxPositions = Math.trunc(Number(p.maxPositions) || 5);
  state.config.minBuyScore = Math.trunc(Number(p.minBuyScore) || 66);
  state.config.feeRate = Number(p.feeRate ?? 0.0015);
  state.config.cashYieldPct = Number(p.cashYieldPct ?? 4.0);
  state.config.strictTPlus = p.strictTPlus !== undefined ? Boolean(p.strictTPlus) : true;
  state.config.allowAfterHoursTest = Boolean(p.allowAfterHoursTest);
  state.config.regimeFilter = p.regimeFilter !== undefined ? Boolean(p.regimeFilter) : true;

  state.cash = Number(p.cash ?? state.config.initialCapital);
  state.peakNav = Number(p.peakNav ?? state.config.initialCapital);
  state.totalCashYield = Number(p.totalCashYield || 0);
  state.lastYieldIso = p.lastYieldIso || '';
  state.tradeIdCounter = Math.max(1, Math.trunc(Number(p.tradeIdCounter) || 1));
  state.snapshotCounter = Math.max(1, Math.trunc(Number(p.snapshotCounter) || 1));
  state.latestCommentary = p.latestCommentary || state.latestCommentary;

  try {
    const parsed = JSON.parse(p.holdingsJson || '[]');
    state.holdings = Array.isArray(parsed) ? parsed : [];
  } catch {
    state.holdings = [];
  }

  state.trades = Array.isArray(cloud.trades) ? cloud.trades.map((t) => ({
    seqId: t.seqId,
    iso: t.iso,
    dateStr: t.dateStr,
    timeStr: t.timeStr,
    sym: t.sym,
    side: t.side,
    source: t.source,
    qty: t.qty,
    price: t.price,
    gross: t.gross,
    fee: t.fee,
    tax: t.tax,
    realizedPnL: t.realizedPnL ?? null,
    realizedPct: t.realizedPct ?? null,
    reason: t.reason,
    createdAt: t.createdAt
  })) : [];

  state.snapshots = Array.isArray(cloud.snapshots) ? cloud.snapshots.slice(-400) : [];

  // Rebuild tradedToday from today's trades
  state.tradedToday = {};
  for (const t of state.trades) {
    if (t.iso) state.tradedToday[t.sym] = t.iso;
  }

  return true;
}
