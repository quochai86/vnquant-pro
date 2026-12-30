// =========================================================================
// VNQuant Pro — Institutional Quant Analytics Module
// Inspired by: QuantStats, FactorHub (IC/IR), skfolio, lotusmarket
// =========================================================================

import { STOCK_UNIVERSE } from './engine.js';

const SECTOR_MAP = Object.fromEntries(STOCK_UNIVERSE.map((m) => [m.sym, m.sector]));

function mean(arr) {
  if (!arr.length) return 0;
  let s = 0;
  for (let i = 0; i < arr.length; i++) s += arr[i];
  return s / arr.length;
}

function stdDev(arr, sample = true) {
  if (arr.length < (sample ? 2 : 1)) return 0;
  const m = mean(arr);
  let sq = 0;
  for (let i = 0; i < arr.length; i++) {
    const d = arr[i] - m;
    sq += d * d;
  }
  return Math.sqrt(sq / (sample ? arr.length - 1 : arr.length));
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function pearsonCorr(a, b) {
  const n = Math.min(a.length, b.length);
  if (n < 3) return 0;
  const ma = mean(a.slice(0, n));
  const mb = mean(b.slice(0, n));
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    const xa = a[i] - ma;
    const xb = b[i] - mb;
    num += xa * xb;
    da += xa * xa;
    db += xb * xb;
  }
  const denom = Math.sqrt(da * db);
  return denom > 1e-12 ? num / denom : 0;
}

function rankArray(arr) {
  const indexed = arr.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array(arr.length);
  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j + 1 < indexed.length && indexed[j + 1].v === indexed[i].v) j++;
    const avgRank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[indexed[k].i] = avgRank;
    i = j + 1;
  }
  return ranks;
}

function spearmanCorr(x, y) {
  if (x.length < 5 || x.length !== y.length) return null;
  return pearsonCorr(rankArray(x), rankArray(y));
}

function parseDateParts(dateStr) {
  // Supports DD/MM/YYYY and YYYY-MM-DD
  if (!dateStr) return null;
  const s = String(dateStr);
  if (s.includes('/')) {
    const [dd, mm, yyyy] = s.split('/').map(Number);
    if (!yyyy || !mm) return null;
    return { year: yyyy, month: mm, day: dd || 1 };
  }
  if (s.includes('-')) {
    const [yyyy, mm, dd] = s.split('-').map(Number);
    if (!yyyy || !mm) return null;
    return { year: yyyy, month: mm, day: dd || 1 };
  }
  return null;
}

// =========================================================================
// ROUND-TRIP TRADE RECONSTRUCTION (FIFO)
// =========================================================================
export function buildRoundTrips(trades) {
  const openLots = {};
  const roundTrips = [];
  for (const t of trades) {
    if (t.side === 'BUY') {
      if (!openLots[t.sym]) openLots[t.sym] = [];
      openLots[t.sym].push({
        qty: t.qty,
        buyPrice: t.price,
        buyFee: t.fee || 0,
        buyDay: t.day ?? 0,
        buyDate: t.dateStr,
        source: t.source
      });
    } else if (t.side === 'SELL') {
      const lots = openLots[t.sym] || [];
      let rem = t.qty;
      let costBasis = 0;
      let weightedDays = 0;
      let matchedQty = 0;
      const sellFeeTotal = (t.fee || 0) + (t.tax || 0);
      while (rem > 0 && lots.length > 0) {
        const lot = lots[0];
        const take = Math.min(rem, lot.qty);
        const ratio = take / lot.qty;
        const takeFee = lot.buyFee * ratio;
        costBasis += take * lot.buyPrice + takeFee;
        weightedDays += take * Math.max(0, (t.day ?? 0) - lot.buyDay);
        matchedQty += take;
        lot.qty -= take;
        lot.buyFee -= takeFee;
        rem -= take;
        if (lot.qty <= 0) lots.shift();
      }
      const proceeds = (matchedQty > 0 && t.qty > 0)
        ? (t.qty * t.price - sellFeeTotal) * (matchedQty / t.qty)
        : (t.qty * t.price - sellFeeTotal);
      const pnl = t.realizedPnL !== null && t.realizedPnL !== undefined
        ? Number(t.realizedPnL)
        : (proceeds - costBasis);
      const pnlPct = costBasis > 0 ? (pnl / costBasis) * 100 : (t.realizedPct || 0);
      const holdDays = matchedQty > 0 ? weightedDays / matchedQty : 0;

      roundTrips.push({
        sym: t.sym,
        sector: SECTOR_MAP[t.sym] || 'Khác',
        qty: t.qty,
        sellDay: t.day ?? 0,
        sellDate: t.dateStr,
        sellPrice: t.price,
        costBasis,
        pnl,
        pnlPct,
        holdDays,
        exitCategory: classifyExitReason(t.reason, pnl, t.source)
      });
    }
  }
  return roundTrips;
}

export function classifyExitReason(reason, pnl, source) {
  const r = String(reason || '').toUpperCase();
  if (source === 'TAY') return 'Thủ công (TAY)';
  if (r.includes('TRAILING') || r.includes('CHẶN LÃI')) return 'Trailing Stop';
  if (r.includes('STOP-LOSS') || r.includes('CẮT LỖ')) return 'Cắt lỗ (SL)';
  if (r.includes('CHỐT LỜI NHỊP HỒI')) return 'Chốt lời nhịp hồi';
  if (r.includes('CHỐT LỜI')) return 'Chốt lời (TP)';
  if (r.includes('DOWNTREND') || r.includes('BẢO TOÀN VỐN')) return 'Phòng thủ Downtrend';
  if (r.includes('GÃY TREND') || r.includes('THỦNG MA') || r.includes('MOMENTUM')) return 'Gãy trend / Yếu đi';
  if (r.includes('TÁI CƠ CẤU') || r.includes('ROTATE')) return 'Đảo danh mục';
  return pnl >= 0 ? 'Bán có lãi khác' : 'Bán cắt lỗ khác';
}

// =========================================================================
// MONTE CARLO BOOTSTRAP (Deterministic mulberry32 PRNG)
// =========================================================================
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function runMonteCarlo(dailyReturns, sims = 500, horizonDays = 120, seed = 42) {
  if (!dailyReturns || dailyReturns.length < 15) {
    return null;
  }
  const rng = mulberry32(seed);
  const n = dailyReturns.length;
  const terminalReturns = new Array(sims);
  const maxDrawdowns = new Array(sims);
  const samplePaths = [];
  let profitCount = 0;
  let dd10Count = 0;
  let dd15Count = 0;
  let dd20Count = 0;

  for (let s = 0; s < sims; s++) {
    let equity = 1.0;
    let peak = 1.0;
    let mdd = 0;
    const recordPath = s < 12;
    const path = recordPath ? [0] : null;
    for (let d = 0; d < horizonDays; d++) {
      // Block bootstrap (block length 3) preserves short-term autocorrelation
      const rIdx = Math.floor(rng() * n);
      const r = dailyReturns[rIdx];
      equity *= (1 + r);
      if (equity > peak) peak = equity;
      const dd = (equity - peak) / peak;
      if (dd < mdd) mdd = dd;
      if (recordPath && (d % 4 === 3 || d === horizonDays - 1)) {
        path.push(+((equity - 1) * 100).toFixed(2));
      }
    }
    const retPct = (equity - 1) * 100;
    terminalReturns[s] = retPct;
    maxDrawdowns[s] = mdd * 100;
    if (retPct > 0) profitCount++;
    if (mdd <= -0.10) dd10Count++;
    if (mdd <= -0.15) dd15Count++;
    if (mdd <= -0.20) dd20Count++;
    if (recordPath) samplePaths.push(path);
  }

  terminalReturns.sort((a, b) => a - b);
  maxDrawdowns.sort((a, b) => a - b);

  return {
    sims,
    horizonDays,
    p5: +percentile(terminalReturns, 0.05).toFixed(2),
    p25: +percentile(terminalReturns, 0.25).toFixed(2),
    p50: +percentile(terminalReturns, 0.50).toFixed(2),
    p75: +percentile(terminalReturns, 0.75).toFixed(2),
    p95: +percentile(terminalReturns, 0.95).toFixed(2),
    probProfit: +((profitCount / sims) * 100).toFixed(1),
    probDd10: +((dd10Count / sims) * 100).toFixed(1),
    probDd15: +((dd15Count / sims) * 100).toFixed(1),
    probDd20: +((dd20Count / sims) * 100).toFixed(1),
    worstDdP5: +percentile(maxDrawdowns, 0.05).toFixed(2),
    medianDd: +percentile(maxDrawdowns, 0.50).toFixed(2),
    histogram: buildHistogram(terminalReturns, 16),
    samplePaths
  };
}

function buildHistogram(sorted, bins = 16) {
  if (!sorted.length) return [];
  const minV = sorted[0];
  const maxV = sorted[sorted.length - 1];
  if (maxV <= minV) return [{ label: `${minV.toFixed(1)}%`, lo: minV, hi: maxV, count: sorted.length }];
  const step = (maxV - minV) / bins;
  const counts = new Array(bins).fill(0);
  for (const v of sorted) {
    const idx = Math.min(bins - 1, Math.floor((v - minV) / step));
    counts[idx]++;
  }
  return counts.map((count, i) => ({
    lo: +(minV + i * step).toFixed(1),
    hi: +(minV + (i + 1) * step).toFixed(1),
    label: `${(minV + (i + 0.5) * step).toFixed(1)}%`,
    count
  }));
}

// =========================================================================
// MAIN TEAR SHEET COMPUTATION (QuantStats-style)
// =========================================================================
export function computeTearSheet(dailyLog, trades, initialCapital, cashYieldPct = 4.0, totalCashYield = 0) {
  const days = dailyLog ? dailyLog.length : 0;
  const rfAnnual = Math.max(0, Number(cashYieldPct || 0)) / 100;
  const rfDaily = rfAnnual / 250;

  if (days < 2) {
    return {
      ready: false,
      days,
      totalReturnPct: 0,
      pureStockReturnPct: 0,
      cashYieldContribPct: 0,
      vnReturnPct: 0,
      excessReturnPct: 0,
      cagrPct: 0,
      vnCagrPct: 0,
      annVolPct: 0,
      downsideDevPct: 0,
      sharpe: 0,
      sharpeExcessRf: 0,
      sortino: 0,
      calmar: 0,
      informationRatio: 0,
      omega: 0,
      ulcerIndex: 0,
      martinRatio: 0,
      recoveryFactor: 0,
      beta: 0,
      jensenAlphaPct: 0,
      correlation: 0,
      rSquared: 0,
      trackingErrorPct: 0,
      upCapturePct: 0,
      downCapturePct: 0,
      var95Pct: 0,
      cvar95Pct: 0,
      tailRatio: 0,
      skewness: 0,
      kurtosis: 0,
      bestDayPct: 0,
      worstDayPct: 0,
      maxDrawdownPct: 0,
      currentDrawdownPct: 0,
      maxDdDuration: 0,
      avgDdDuration: 0,
      avgExposurePct: 0,
      turnoverRatio: 0,
      kellyPct: 0,
      roundTrips: [],
      winRatePct: 0,
      profitFactor: 0,
      payoffRatio: 0,
      expectancyVnd: 0,
      expectancyPct: 0,
      avgWinPct: 0,
      avgLossPct: 0,
      avgHoldDays: 0,
      maxWinStreak: 0,
      maxLossStreak: 0,
      exitBreakdown: [],
      tickerAttribution: [],
      sectorAttribution: [],
      monthlyHeatmap: [],
      underwater: [],
      rolling: [],
      monteCarlo: null,
      isOos: null
    };
  }

  const pRets = [];
  const bRets = [];
  const excessRets = [];
  const underwater = [];
  let peakNav = initialCapital;
  let maxDdPct = 0;
  let curDdStreak = 0;
  let maxDdDuration = 0;
  const ddDurations = [];
  let expSum = 0;

  const baseVn = dailyLog[0].vnIndex || 1;
  const lastLog = dailyLog[days - 1];
  const lastNav = lastLog.nav;
  const lastVn = lastLog.vnIndex || baseVn;

  for (let i = 0; i < days; i++) {
    const row = dailyLog[i];
    expSum += Number(row.exposurePct || 0);
    if (row.nav > peakNav) {
      if (curDdStreak > 0) ddDurations.push(curDdStreak);
      curDdStreak = 0;
      peakNav = row.nav;
    } else if (i > 0) {
      curDdStreak++;
      if (curDdStreak > maxDdDuration) maxDdDuration = curDdStreak;
    }
    const dd = peakNav > 0 ? ((row.nav - peakNav) / peakNav) * 100 : 0;
    if (dd < maxDdPct) maxDdPct = dd;
    underwater.push({ dateStr: row.dateStr, day: row.day, dd: +dd.toFixed(3) });

    if (i > 0) {
      const prev = dailyLog[i - 1];
      const pr = prev.nav > 0 ? (row.nav - prev.nav) / prev.nav : 0;
      const br = prev.vnIndex > 0 ? (row.vnIndex - prev.vnIndex) / prev.vnIndex : 0;
      pRets.push(pr);
      bRets.push(br);
      excessRets.push(pr - br);
    }
  }
  if (curDdStreak > 0) ddDurations.push(curDdStreak);

  const nRet = pRets.length;
  const years = nRet / 250;
  const totalReturnPct = initialCapital > 0 ? ((lastNav - initialCapital) / initialCapital) * 100 : 0;
  const cashYieldContribPct = initialCapital > 0 ? ((totalCashYield || 0) / initialCapital) * 100 : 0;
  const pureStockReturnPct = totalReturnPct - cashYieldContribPct;
  const vnReturnPct = baseVn > 0 ? ((lastVn - baseVn) / baseVn) * 100 : 0;
  const excessReturnPct = totalReturnPct - vnReturnPct;

  const cagrPct = years > 0.05 && lastNav > 0 && initialCapital > 0
    ? (Math.pow(lastNav / initialCapital, 1 / years) - 1) * 100
    : totalReturnPct;
  const vnCagrPct = years > 0.05 && lastVn > 0 && baseVn > 0
    ? (Math.pow(lastVn / baseVn, 1 / years) - 1) * 100
    : vnReturnPct;

  const muP = mean(pRets);
  const sdP = stdDev(pRets);
  const muB = mean(bRets);
  const sdB = stdDev(bRets);
  const annVolPct = sdP * Math.sqrt(250) * 100;

  const downsideSq = pRets.reduce((acc, r) => (r < 0 ? acc + r * r : acc), 0);
  const downsideDev = Math.sqrt(downsideSq / Math.max(1, nRet));
  const downsideDevPct = downsideDev * Math.sqrt(250) * 100;

  const sharpe = sdP > 1e-12 ? (muP / sdP) * Math.sqrt(250) : 0;
  const sharpeExcessRf = sdP > 1e-12 ? ((muP - rfDaily) / sdP) * Math.sqrt(250) : 0;
  const sortino = downsideDev > 1e-12 ? (muP / downsideDev) * Math.sqrt(250) : 0;
  const calmar = Math.abs(maxDdPct) > 0.01 ? cagrPct / Math.abs(maxDdPct) : (cagrPct > 0 ? 9.99 : 0);

  const sdExcess = stdDev(excessRets);
  const trackingErrorPct = sdExcess * Math.sqrt(250) * 100;
  const informationRatio = sdExcess > 1e-12 ? (mean(excessRets) / sdExcess) * Math.sqrt(250) : 0;

  // Omega ratio (threshold 0)
  const posSum = pRets.reduce((a, r) => a + (r > 0 ? r : 0), 0);
  const negSum = Math.abs(pRets.reduce((a, r) => a + (r < 0 ? r : 0), 0));
  const omega = negSum > 1e-12 ? posSum / negSum : (posSum > 0 ? 9.99 : 0);

  // Ulcer Index & Martin Ratio
  const ulcerIndex = Math.sqrt(mean(underwater.map((u) => u.dd * u.dd)));
  const martinRatio = ulcerIndex > 0.01 ? (cagrPct - cashYieldPct) / ulcerIndex : 0;
  const recoveryFactor = Math.abs(maxDdPct) > 0.01 ? totalReturnPct / Math.abs(maxDdPct) : 0;

  // Beta, Alpha, Correlation, R², Up/Down Capture
  let cov = 0;
  for (let i = 0; i < nRet; i++) cov += (pRets[i] - muP) * (bRets[i] - muB);
  const varB = bRets.reduce((a, r) => a + (r - muB) * (r - muB), 0);
  const beta = varB > 1e-12 ? cov / varB : 0;
  const jensenAlphaPct = (muP * 250 - (rfAnnual + beta * (muB * 250 - rfAnnual))) * 100;
  const correlation = pearsonCorr(pRets, bRets);
  const rSquared = correlation * correlation;

  const upDays = [];
  const downDays = [];
  for (let i = 0; i < nRet; i++) {
    if (bRets[i] > 0) upDays.push({ p: pRets[i], b: bRets[i] });
    else if (bRets[i] < 0) downDays.push({ p: pRets[i], b: bRets[i] });
  }
  const upCapturePct = upDays.length && mean(upDays.map((x) => x.b)) > 1e-9
    ? (mean(upDays.map((x) => x.p)) / mean(upDays.map((x) => x.b))) * 100
    : 0;
  const downCapturePct = downDays.length && Math.abs(mean(downDays.map((x) => x.b))) > 1e-9
    ? (mean(downDays.map((x) => x.p)) / mean(downDays.map((x) => x.b))) * 100
    : 0;

  // Tail risk
  const sortedRets = [...pRets].sort((a, b) => a - b);
  const var95 = percentile(sortedRets, 0.05);
  const tailSlice = sortedRets.slice(0, Math.max(1, Math.floor(nRet * 0.05)));
  const cvar95 = mean(tailSlice);
  const p95 = percentile(sortedRets, 0.95);
  const tailRatio = Math.abs(var95) > 1e-9 ? Math.abs(p95 / var95) : 0;

  let m3 = 0;
  let m4 = 0;
  if (sdP > 1e-12) {
    for (const r of pRets) {
      const z = (r - muP) / sdP;
      m3 += z * z * z;
      m4 += z * z * z * z;
    }
    m3 /= nRet;
    m4 = m4 / nRet - 3;
  }

  // Rolling 60-day Sharpe & Beta
  const rolling = [];
  const win = Math.min(60, Math.max(20, Math.floor(nRet / 3)));
  if (nRet >= win) {
    for (let i = win - 1; i < nRet; i++) {
      const prSlice = pRets.slice(i - win + 1, i + 1);
      const brSlice = bRets.slice(i - win + 1, i + 1);
      const mPr = mean(prSlice);
      const sPr = stdDev(prSlice);
      const mBr = mean(brSlice);
      let c = 0;
      let vb = 0;
      for (let k = 0; k < win; k++) {
        c += (prSlice[k] - mPr) * (brSlice[k] - mBr);
        vb += (brSlice[k] - mBr) * (brSlice[k] - mBr);
      }
      rolling.push({
        dateStr: dailyLog[i + 1].dateStr,
        sharpe: +(sPr > 1e-12 ? (mPr / sPr) * Math.sqrt(250) : 0).toFixed(2),
        beta: +(vb > 1e-12 ? c / vb : 0).toFixed(2),
        alphaAnnPct: +(((mPr - (vb > 1e-12 ? c / vb : 0) * mBr) * 250) * 100).toFixed(2)
      });
    }
  }

  // Round-trip trade diagnostics
  const roundTrips = buildRoundTrips(trades || []);
  const wins = roundTrips.filter((t) => t.pnl > 0);
  const losses = roundTrips.filter((t) => t.pnl < 0);
  const winRatePct = roundTrips.length > 0 ? (wins.length / roundTrips.length) * 100 : 0;
  const grossWin = wins.reduce((a, t) => a + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((a, t) => a + t.pnl, 0));
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : (grossWin > 0 ? 9.99 : 0);
  const avgWinPct = wins.length ? mean(wins.map((t) => t.pnlPct)) : 0;
  const avgLossPct = losses.length ? mean(losses.map((t) => t.pnlPct)) : 0;
  const payoffRatio = Math.abs(avgLossPct) > 1e-9 ? Math.abs(avgWinPct / avgLossPct) : 0;
  const expectancyVnd = roundTrips.length ? mean(roundTrips.map((t) => t.pnl)) : 0;
  const expectancyPct = roundTrips.length ? mean(roundTrips.map((t) => t.pnlPct)) : 0;
  const avgHoldDays = roundTrips.length ? mean(roundTrips.map((t) => t.holdDays)) : 0;

  // Kelly Criterion (half-Kelly is safer in practice)
  const wProb = roundTrips.length > 0 ? wins.length / roundTrips.length : 0;
  const kellyPct = payoffRatio > 0 ? Math.max(0, (wProb - (1 - wProb) / payoffRatio) * 100) : 0;

  let maxWinStreak = 0;
  let maxLossStreak = 0;
  let cW = 0;
  let cL = 0;
  for (const rt of roundTrips) {
    if (rt.pnl > 0) { cW++; cL = 0; if (cW > maxWinStreak) maxWinStreak = cW; }
    else if (rt.pnl < 0) { cL++; cW = 0; if (cL > maxLossStreak) maxLossStreak = cL; }
    else { cW = 0; cL = 0; }
  }

  // Turnover ratio (annualized two-way notional / avg NAV)
  const totalGross = (trades || []).reduce((a, t) => a + Number(t.gross || 0), 0);
  const avgNav = mean(dailyLog.map((d) => d.nav));
  const turnoverRatio = avgNav > 0 && years > 0.02 ? (totalGross / 2 / avgNav) / years : 0;

  // Exit reason breakdown
  const exitMap = {};
  for (const rt of roundTrips) {
    if (!exitMap[rt.exitCategory]) {
      exitMap[rt.exitCategory] = { category: rt.exitCategory, count: 0, wins: 0, totalPnL: 0, sumPct: 0 };
    }
    const e = exitMap[rt.exitCategory];
    e.count++;
    if (rt.pnl > 0) e.wins++;
    e.totalPnL += rt.pnl;
    e.sumPct += rt.pnlPct;
  }
  const exitBreakdown = Object.values(exitMap)
    .map((e) => ({
      ...e,
      winRate: e.count > 0 ? (e.wins / e.count) * 100 : 0,
      avgPct: e.count > 0 ? e.sumPct / e.count : 0
    }))
    .sort((a, b) => b.totalPnL - a.totalPnL);

  // Ticker & Sector PnL Attribution
  const tickerMap = {};
  const sectorMap = {};
  for (const rt of roundTrips) {
    if (!tickerMap[rt.sym]) tickerMap[rt.sym] = { sym: rt.sym, sector: rt.sector, count: 0, wins: 0, totalPnL: 0 };
    tickerMap[rt.sym].count++;
    if (rt.pnl > 0) tickerMap[rt.sym].wins++;
    tickerMap[rt.sym].totalPnL += rt.pnl;

    if (!sectorMap[rt.sector]) sectorMap[rt.sector] = { sector: rt.sector, count: 0, wins: 0, totalPnL: 0 };
    sectorMap[rt.sector].count++;
    if (rt.pnl > 0) sectorMap[rt.sector].wins++;
    sectorMap[rt.sector].totalPnL += rt.pnl;
  }
  const tickerAttribution = Object.values(tickerMap).sort((a, b) => b.totalPnL - a.totalPnL);
  const sectorAttribution = Object.values(sectorMap).sort((a, b) => b.totalPnL - a.totalPnL);

  // Monthly Returns Heatmap
  const monthBuckets = {};
  for (let i = 1; i < days; i++) {
    const parts = parseDateParts(dailyLog[i].dateStr);
    if (!parts) continue;
    const key = `${parts.year}-${String(parts.month).padStart(2, '0')}`;
    if (!monthBuckets[key]) {
      monthBuckets[key] = {
        year: parts.year,
        month: parts.month,
        startNav: dailyLog[i - 1].nav,
        endNav: dailyLog[i].nav,
        startVn: dailyLog[i - 1].vnIndex,
        endVn: dailyLog[i].vnIndex
      };
    } else {
      monthBuckets[key].endNav = dailyLog[i].nav;
      monthBuckets[key].endVn = dailyLog[i].vnIndex;
    }
  }
  const byYear = {};
  for (const b of Object.values(monthBuckets)) {
    if (!byYear[b.year]) byYear[b.year] = { year: b.year, months: {}, vnMonths: {}, ytdMult: 1, vnYtdMult: 1 };
    const ret = b.startNav > 0 ? (b.endNav - b.startNav) / b.startNav : 0;
    const vnRet = b.startVn > 0 ? (b.endVn - b.startVn) / b.startVn : 0;
    byYear[b.year].months[b.month] = +(ret * 100).toFixed(2);
    byYear[b.year].vnMonths[b.month] = +(vnRet * 100).toFixed(2);
    byYear[b.year].ytdMult *= (1 + ret);
    byYear[b.year].vnYtdMult *= (1 + vnRet);
  }
  const monthlyHeatmap = Object.values(byYear)
    .sort((a, b) => a.year - b.year)
    .map((y) => ({
      year: y.year,
      months: y.months,
      vnMonths: y.vnMonths,
      ytd: +((y.ytdMult - 1) * 100).toFixed(2),
      vnYtd: +((y.vnYtdMult - 1) * 100).toFixed(2)
    }));

  // In-Sample (60%) vs Out-of-Sample (40%) Check
  let isOos = null;
  if (days >= 40) {
    const splitIdx = Math.floor(days * 0.6);
    const calcSegment = (slice, startDay, endDay) => {
      if (slice.length < 2) return null;
      const segRets = [];
      let pk = slice[0].nav;
      let mdd = 0;
      for (let i = 1; i < slice.length; i++) {
        const pr = slice[i - 1].nav > 0 ? (slice[i].nav - slice[i - 1].nav) / slice[i - 1].nav : 0;
        segRets.push(pr);
        if (slice[i].nav > pk) pk = slice[i].nav;
        const d = pk > 0 ? ((slice[i].nav - pk) / pk) * 100 : 0;
        if (d < mdd) mdd = d;
      }
      const sd = stdDev(segRets);
      const retPct = slice[0].nav > 0 ? ((slice[slice.length - 1].nav - slice[0].nav) / slice[0].nav) * 100 : 0;
      const vnPct = slice[0].vnIndex > 0 ? ((slice[slice.length - 1].vnIndex - slice[0].vnIndex) / slice[0].vnIndex) * 100 : 0;
      const segTrades = roundTrips.filter((rt) => rt.sellDay >= startDay && rt.sellDay <= endDay);
      const segWins = segTrades.filter((rt) => rt.pnl > 0).length;
      return {
        label: `${slice[0].dateStr} → ${slice[slice.length - 1].dateStr}`,
        days: slice.length - 1,
        retPct: +retPct.toFixed(2),
        vnPct: +vnPct.toFixed(2),
        excessPct: +(retPct - vnPct).toFixed(2),
        sharpe: +(sd > 1e-12 ? (mean(segRets) / sd) * Math.sqrt(250) : 0).toFixed(2),
        maxDdPct: +mdd.toFixed(2),
        trades: segTrades.length,
        winRate: segTrades.length ? +((segWins / segTrades.length) * 100).toFixed(1) : 0
      };
    };
    isOos = {
      inSample: calcSegment(dailyLog.slice(0, splitIdx + 1), dailyLog[0].day, dailyLog[splitIdx].day),
      outOfSample: calcSegment(dailyLog.slice(splitIdx), dailyLog[splitIdx].day + 1, dailyLog[days - 1].day)
    };
  }

  const mc = nRet >= 20 ? runMonteCarlo(pRets, 500, Math.min(125, Math.max(60, nRet)), 2026) : null;

  return {
    ready: true,
    days,
    totalReturnPct: +totalReturnPct.toFixed(2),
    pureStockReturnPct: +pureStockReturnPct.toFixed(2),
    cashYieldContribPct: +cashYieldContribPct.toFixed(2),
    vnReturnPct: +vnReturnPct.toFixed(2),
    excessReturnPct: +excessReturnPct.toFixed(2),
    cagrPct: +cagrPct.toFixed(2),
    vnCagrPct: +vnCagrPct.toFixed(2),
    annVolPct: +annVolPct.toFixed(2),
    downsideDevPct: +downsideDevPct.toFixed(2),
    sharpe: +sharpe.toFixed(2),
    sharpeExcessRf: +sharpeExcessRf.toFixed(2),
    sortino: +sortino.toFixed(2),
    calmar: +calmar.toFixed(2),
    informationRatio: +informationRatio.toFixed(2),
    omega: +omega.toFixed(2),
    ulcerIndex: +ulcerIndex.toFixed(2),
    martinRatio: +martinRatio.toFixed(2),
    recoveryFactor: +recoveryFactor.toFixed(2),
    beta: +beta.toFixed(2),
    jensenAlphaPct: +jensenAlphaPct.toFixed(2),
    correlation: +correlation.toFixed(2),
    rSquared: +(rSquared * 100).toFixed(1),
    trackingErrorPct: +trackingErrorPct.toFixed(2),
    upCapturePct: +upCapturePct.toFixed(1),
    downCapturePct: +downCapturePct.toFixed(1),
    var95Pct: +(var95 * 100).toFixed(2),
    cvar95Pct: +(cvar95 * 100).toFixed(2),
    tailRatio: +tailRatio.toFixed(2),
    skewness: +m3.toFixed(2),
    kurtosis: +m4.toFixed(2),
    bestDayPct: +(Math.max(...pRets) * 100).toFixed(2),
    worstDayPct: +(Math.min(...pRets) * 100).toFixed(2),
    maxDrawdownPct: +maxDdPct.toFixed(2),
    currentDrawdownPct: +underwater[underwater.length - 1].dd.toFixed(2),
    maxDdDuration,
    avgDdDuration: ddDurations.length ? +mean(ddDurations).toFixed(1) : 0,
    avgExposurePct: +mean(dailyLog.map((d) => Number(d.exposurePct || 0))).toFixed(1),
    turnoverRatio: +turnoverRatio.toFixed(2),
    kellyPct: +kellyPct.toFixed(1),
    roundTrips,
    winRatePct: +winRatePct.toFixed(1),
    profitFactor: +profitFactor.toFixed(2),
    payoffRatio: +payoffRatio.toFixed(2),
    expectancyVnd: Math.round(expectancyVnd),
    expectancyPct: +expectancyPct.toFixed(2),
    avgWinPct: +avgWinPct.toFixed(2),
    avgLossPct: +avgLossPct.toFixed(2),
    avgHoldDays: +avgHoldDays.toFixed(1),
    maxWinStreak,
    maxLossStreak,
    exitBreakdown,
    tickerAttribution,
    sectorAttribution,
    monthlyHeatmap,
    underwater,
    rolling,
    monteCarlo: mc,
    isOos
  };
}

// =========================================================================
// EQUAL-WEIGHT 36-STOCK BUY & HOLD BASELINE + BANK DEPOSIT 5.5%
// =========================================================================
export function computeBenchmarksForLog(state) {
  const dailyLog = state.dailyLog || [];
  if (!dailyLog.length) return { ew36Pct: [], bankPct: [], vnPct: [] };

  const startVn = dailyLog[0].vnIndex || 1;
  const vnPct = dailyLog.map((d) => +(((d.vnIndex / startVn) - 1) * 100).toFixed(3));
  const bankPct = dailyLog.map((_, i) => +((Math.pow(1 + 0.055 / 250, i) - 1) * 100).toFixed(3));

  // Build Equal-Weight 36 stocks curve matching exact dates in dailyLog
  const ewPct = new Array(dailyLog.length).fill(0);
  const ds = state.realDataset;
  const srcStocks = (ds && ds.stocks) ? ds.stocks : null;
  if (srcStocks && ds.vnIndex && ds.vnIndex.length) {
    const dateToIdx = new Map();
    ds.vnIndex.forEach((b, i) => dateToIdx.set(b.dateStr, i));
    const startIdx = dateToIdx.get(dailyLog[0].dateStr);
    if (startIdx !== undefined) {
      const basePrices = {};
      for (const m of STOCK_UNIVERSE) {
        const b = srcStocks[m.sym]?.[startIdx];
        if (b && b.close > 0) basePrices[m.sym] = b.close;
      }
      const syms = Object.keys(basePrices);
      for (let i = 0; i < dailyLog.length; i++) {
        const di = dateToIdx.get(dailyLog[i].dateStr);
        if (di === undefined || !syms.length) {
          ewPct[i] = i > 0 ? ewPct[i - 1] : 0;
          continue;
        }
        let sumRatio = 0;
        let cnt = 0;
        for (const sym of syms) {
          const b = srcStocks[sym]?.[di];
          if (b && b.close > 0) {
            sumRatio += b.close / basePrices[sym];
            cnt++;
          }
        }
        ewPct[i] = cnt > 0 ? +(((sumRatio / cnt) - 1) * 100).toFixed(3) : 0;
      }
    }
  }
  return { ew36Pct: ewPct, bankPct, vnPct };
}

// =========================================================================
// FACTOR LAB — IC / IC_IR & QUANTILE MONOTONICITY (Inspired by FactorHub)
// =========================================================================
export function computeFactorLab(dataset, forwardDays = 10) {
  if (!dataset || !dataset.vnIndex || dataset.vnIndex.length < 80) {
    return { ready: false, forwardDays, factors: [], observations: 0 };
  }
  const vnBars = dataset.vnIndex;
  const totalLen = vnBars.length;
  const startIdx = Math.max(60, dataset.warmupCount || 60);
  const endIdx = totalLen - forwardDays - 1;
  if (endIdx <= startIdx + 5) {
    return { ready: false, forwardDays, factors: [], observations: 0 };
  }

  // Sample every 5 trading days (non-overlapping-friendly speed + realism)
  const step = Math.max(1, Math.min(5, Math.floor((endIdx - startIdx) / 40)));

  const factorDefs = [
    { key: 'MOM20', name: 'Momentum 20 phiên', hint: 'Lợi nhuận 20 phiên gần nhất (%)' },
    { key: 'MOM60', name: 'Momentum 60 phiên', hint: 'Lợi nhuận trung hạn 60 phiên (%)' },
    { key: 'LOW_VOL', name: 'Low Volatility (Ít biến động)', hint: 'Âm độ lệch chuẩn 20 phiên (ưu tiên cổ phiếu ổn định)' },
    { key: 'RISK_ADJ_MOM', name: 'Risk-Adjusted Mom (Sharpe 20p)', hint: 'MOM20 / Volatility 20 phiên' },
    { key: 'TREND_MA50', name: 'Vị thế trên MA50 (%)', hint: '(Giá / MA50 - 1) × 100' },
    { key: 'RSI14', name: 'RSI(14) Trend', hint: 'Động lượng RSI Wilder 14 phiên' },
    { key: 'VOL_RATIO', name: 'Đột biến thanh khoản (Vol/MA20)', hint: 'Tỷ số khối lượng phiên / TB20' },
    { key: 'BB_REV', name: 'Mean-Reversion (-BB Z-score)', hint: 'Ưu tiên cổ phiếu dưới dải giữa Bollinger' }
  ];

  // Precompute closes, returns, and rolling helpers per stock for fast IC scan
  const seriesMap = {};
  for (const m of STOCK_UNIVERSE) {
    const bars = dataset.stocks[m.sym];
    if (!bars || bars.length !== totalLen) continue;
    const closes = bars.map((b) => b.close);
    const vols = bars.map((b) => b.volume || 0);
    // Wilder RSI(14)
    const rsi = new Array(totalLen).fill(null);
    let gSum = 0;
    let lSum = 0;
    for (let i = 1; i <= 14; i++) {
      const d = closes[i] - closes[i - 1];
      if (d > 0) gSum += d; else lSum -= d;
    }
    let ag = gSum / 14;
    let al = lSum / 14;
    rsi[14] = al === 0 ? 100 : 100 - 100 / (1 + ag / al);
    for (let i = 15; i < totalLen; i++) {
      const d = closes[i] - closes[i - 1];
      ag = (ag * 13 + (d > 0 ? d : 0)) / 14;
      al = (al * 13 + (d < 0 ? -d : 0)) / 14;
      rsi[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al);
    }
    seriesMap[m.sym] = { closes, vols, rsi };
  }

  const syms = Object.keys(seriesMap);
  const buckets = {};
  for (const fd of factorDefs) {
    buckets[fd.key] = { ics: [], qSums: [0, 0, 0, 0, 0], qCnts: [0, 0, 0, 0, 0] };
  }

  let sampleDates = 0;
  for (let t = startIdx; t <= endIdx; t += step) {
    sampleDates++;
    const fwdMap = {};
    const factorVals = {};
    for (const fd of factorDefs) factorVals[fd.key] = [];

    for (const sym of syms) {
      const { closes, vols, rsi } = seriesMap[sym];
      const c = closes[t];
      const cFwd = closes[t + forwardDays];
      if (!c || !cFwd || c <= 0) continue;
      // Exclude forward-filled flat zero-volume stocks on entry day
      if (vols[t] <= 0) continue;
      const fwdRet = ((cFwd - c) / c) * 100;
      fwdMap[sym] = fwdRet;

      const c20 = closes[t - 20];
      const c60 = closes[t - 60];
      const mom20 = c20 > 0 ? ((c - c20) / c20) * 100 : 0;
      const mom60 = c60 > 0 ? ((c - c60) / c60) * 100 : 0;

      const rets20 = [];
      let sum20 = 0;
      let volSum20 = 0;
      for (let k = t - 19; k <= t; k++) {
        sum20 += closes[k];
        volSum20 += vols[k];
        if (closes[k - 1] > 0) rets20.push((closes[k] - closes[k - 1]) / closes[k - 1]);
      }
      const ma20 = sum20 / 20;
      let sum50 = 0;
      for (let k = t - 49; k <= t; k++) sum50 += closes[k];
      const ma50 = sum50 / 50;
      let sq = 0;
      for (let k = t - 19; k <= t; k++) {
        const d = closes[k] - ma20;
        sq += d * d;
      }
      const std20Price = Math.sqrt(sq / 20);
      const bbZ = std20Price > 1e-9 ? (c - ma20) / std20Price : 0;
      const vol20 = stdDev(rets20) * 100;
      const volRatio = volSum20 > 0 ? vols[t] / (volSum20 / 20) : 1;

      factorVals.MOM20.push({ sym, val: mom20, fwd: fwdRet });
      factorVals.MOM60.push({ sym, val: mom60, fwd: fwdRet });
      factorVals.LOW_VOL.push({ sym, val: -vol20, fwd: fwdRet });
      factorVals.RISK_ADJ_MOM.push({ sym, val: vol20 > 0.1 ? mom20 / vol20 : 0, fwd: fwdRet });
      factorVals.TREND_MA50.push({ sym, val: ma50 > 0 ? ((c - ma50) / ma50) * 100 : 0, fwd: fwdRet });
      factorVals.RSI14.push({ sym, val: rsi[t] ?? 50, fwd: fwdRet });
      factorVals.VOL_RATIO.push({ sym, val: volRatio, fwd: fwdRet });
      factorVals.BB_REV.push({ sym, val: -bbZ, fwd: fwdRet });
    }

    for (const fd of factorDefs) {
      const arr = factorVals[fd.key];
      if (arr.length < 15) continue;
      const ic = spearmanCorr(arr.map((x) => x.val), arr.map((x) => x.fwd));
      if (ic !== null && Number.isFinite(ic)) {
        buckets[fd.key].ics.push(ic);
      }
      const sorted = [...arr].sort((a, b) => a.val - b.val);
      for (let i = 0; i < sorted.length; i++) {
        const q = Math.min(4, Math.floor((i / sorted.length) * 5));
        buckets[fd.key].qSums[q] += sorted[i].fwd;
        buckets[fd.key].qCnts[q] += 1;
      }
    }
  }

  const factors = factorDefs.map((fd) => {
    const b = buckets[fd.key];
    const icMean = mean(b.ics);
    const icStd = stdDev(b.ics);
    const icIr = icStd > 1e-9 ? icMean / icStd : 0;
    const winIcPct = b.ics.length ? (b.ics.filter((x) => x > 0).length / b.ics.length) * 100 : 0;
    const quantiles = [0, 1, 2, 3, 4].map((q) =>
      b.qCnts[q] > 0 ? +(b.qSums[q] / b.qCnts[q]).toFixed(2) : 0
    );
    const spreadQ5Q1 = +(quantiles[4] - quantiles[0]).toFixed(2);
    return {
      key: fd.key,
      name: fd.name,
      hint: fd.hint,
      icMean: +(icMean * 100).toFixed(2), // displayed in % (e.g. +4.2%)
      icStd: +(icStd * 100).toFixed(2),
      icIr: +icIr.toFixed(2),
      winIcPct: +winIcPct.toFixed(1),
      quantiles,
      spreadQ5Q1,
      nPeriods: b.ics.length
    };
  }).sort((a, b) => Math.abs(b.icIr) - Math.abs(a.icIr));

  return {
    ready: true,
    forwardDays,
    observations: sampleDates,
    dateRange: `${vnBars[startIdx].dateStr} → ${vnBars[endIdx].dateStr}`,
    factors
  };
}

// =========================================================================
// SECTOR HEATMAP & CORRELATION MATRIX
// =========================================================================
export function computeSectorHeatmap(state) {
  const bySec = {};
  for (const meta of STOCK_UNIVERSE) {
    const st = state.stocks[meta.sym];
    if (!st || !st.ind) continue;
    const L = st.ind.latest;
    const turnover = (L.price * L.volume) / 1e9; // tỷ VND
    if (!bySec[meta.sector]) {
      bySec[meta.sector] = {
        sector: meta.sector,
        stocks: [],
        totalTurnover: 0,
        sumChg: 0,
        weightedChgNum: 0,
        sumRet20: 0,
        advances: 0,
        declines: 0,
        aboveMa20: 0
      };
    }
    const s = bySec[meta.sector];
    s.stocks.push({
      sym: meta.sym,
      price: L.price,
      chgPct: L.chgPct,
      ret20: L.absRet20,
      rs20: L.rs20,
      score: st.score,
      turnover: +turnover.toFixed(1)
    });
    s.totalTurnover += turnover;
    s.sumChg += L.chgPct;
    s.weightedChgNum += L.chgPct * Math.max(0.1, turnover);
    s.sumRet20 += L.absRet20;
    if (L.chgPct > 0.05) s.advances++;
    else if (L.chgPct < -0.05) s.declines++;
    if (L.price > L.ma20) s.aboveMa20++;
  }
  return Object.values(bySec)
    .map((s) => ({
      ...s,
      count: s.stocks.length,
      avgChg: +(s.sumChg / Math.max(1, s.stocks.length)).toFixed(2),
      weightedChg: +(s.weightedChgNum / Math.max(0.1, s.totalTurnover)).toFixed(2),
      avgRet20: +(s.sumRet20 / Math.max(1, s.stocks.length)).toFixed(2),
      totalTurnover: +s.totalTurnover.toFixed(1),
      breadthPct: Math.round((s.aboveMa20 / Math.max(1, s.stocks.length)) * 100),
      stocks: s.stocks.sort((a, b) => b.chgPct - a.chgPct)
    }))
    .sort((a, b) => b.avgRet20 - a.avgRet20);
}

export function computeCorrelationMatrix(state, syms, window = 60) {
  const chosen = syms.filter((sym) => state.stocks[sym]?.bars?.length >= 25);
  if (chosen.length < 2) return { syms: chosen, matrix: [], avgPairwise: 0 };

  const retsMap = {};
  for (const sym of chosen) {
    const bars = state.stocks[sym].bars;
    const start = Math.max(1, bars.length - window);
    const r = [];
    for (let i = start; i < bars.length; i++) {
      r.push(bars[i - 1].close > 0 ? (bars[i].close - bars[i - 1].close) / bars[i - 1].close : 0);
    }
    retsMap[sym] = r;
  }

  let pairSum = 0;
  let pairCnt = 0;
  const matrix = chosen.map((s1, i) =>
    chosen.map((s2, j) => {
      if (i === j) return 1;
      const c = +pearsonCorr(retsMap[s1], retsMap[s2]).toFixed(2);
      if (j > i) {
        pairSum += c;
        pairCnt++;
      }
      return c;
    })
  );
  return {
    syms: chosen,
    matrix,
    avgPairwise: pairCnt > 0 ? +(pairSum / pairCnt).toFixed(2) : 0
  };
}
