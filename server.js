import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.join(__dirname, 'dist');

const SYMBOLS = [
  'VCB', 'TCB', 'MBB', 'CTG', 'ACB', 'STB', 'BID',
  'SSI', 'VND', 'VCI',
  'FPT', 'CMG',
  'MWG', 'FRT', 'PNJ',
  'HPG', 'HSG', 'NKG',
  'VHM', 'DXG', 'KDH',
  'KBC', 'SZC', 'GVR',
  'GAS', 'PVD', 'PLX', 'POW',
  'REE', 'PC1',
  'DGC', 'DCM',
  'GMD', 'HAH',
  'VNM', 'VHC'
];
const WARMUP_BARS = 80;
const HISTORY_FETCH_SIZE = 580; // ~2.3 years covering 80 warmup + 480 real trading sessions
const HISTORY_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const LIVE_CACHE_TTL_MS = 15 * 1000; // 15 seconds
const INTRADAY_CACHE_TTL_MS = 4 * 1000; // 4 seconds real-time order book cache

let historyCache = { fetchedAt: 0, payload: null };
let inFlightHistory = null;
let liveCache = { fetchedAt: 0, payload: null };
let intradayCache = { fetchedAt: 0, payload: null };
let inFlightIntraday = null;

function getHoseTick(price) {
  if (price < 10000) return 10;
  if (price < 50000) return 50;
  return 100;
}

function roundHosePrice(price) {
  const tick = getHoseTick(price);
  return Math.max(tick, Math.round(price / tick) * tick);
}

function getCeilingPrice(ref) {
  const raw = ref * 1.07;
  const tick = getHoseTick(raw);
  return Math.floor((raw + 1e-6) / tick) * tick;
}

function getFloorPrice(ref) {
  const raw = ref * 0.93;
  const tick = getHoseTick(raw);
  return Math.ceil((raw - 1e-6) / tick) * tick;
}

function isoToVN(iso) {
  const [y, m, d] = String(iso).split('-');
  return `${d}/${m}/${y}`;
}

function getVietnamMarketClock() {
  const now = new Date();
  const vnMs = now.getTime() + 7 * 3600 * 1000;
  const vn = new Date(vnMs);
  const day = vn.getUTCDay();
  const hh = vn.getUTCHours();
  const mm = vn.getUTCMinutes();
  const ss = vn.getUTCSeconds();
  const mins = hh * 60 + mm;
  const todayIso = vn.toISOString().slice(0, 10);
  const timeStr = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;

  let phase = 'CLOSED';
  let phaseLabel = 'Ngoài giờ giao dịch';
  let isTradingLive = false;

  if (day === 0 || day === 6) {
    phase = 'WEEKEND';
    phaseLabel = 'Cuối tuần (Sàn đóng cửa)';
  } else if (mins < 9 * 60) {
    phase = 'PRE_OPEN';
    phaseLabel = 'Chờ mở cửa (9:00)';
  } else if (mins < 9 * 60 + 15) {
    phase = 'ATO';
    phaseLabel = 'Phiên ATO (9:00–9:15)';
    isTradingLive = true;
  } else if (mins < 11 * 60 + 30) {
    phase = 'MORNING';
    phaseLabel = 'Đang khớp lệnh sáng (LIVE)';
    isTradingLive = true;
  } else if (mins < 13 * 60) {
    phase = 'LUNCH';
    phaseLabel = 'Nghỉ trưa (11:30–13:00)';
  } else if (mins < 14 * 60 + 30) {
    phase = 'AFTERNOON';
    phaseLabel = 'Đang khớp lệnh chiều (LIVE)';
    isTradingLive = true;
  } else if (mins < 14 * 60 + 45) {
    phase = 'ATC';
    phaseLabel = 'Phiên ATC (14:30–14:45)';
    isTradingLive = true;
  } else {
    phase = 'CLOSED';
    phaseLabel = 'Đã đóng cửa phiên (EOD)';
  }

  const todayEodClosed = day >= 1 && day <= 5 && mins >= 14 * 60 + 50;

  return {
    todayIso,
    todayVN: isoToVN(todayIso),
    vnTime: timeStr,
    phase,
    phaseLabel,
    isTradingLive,
    todayEodClosed
  };
}

async function fetchJsonWithTimeout(url, timeoutMs = 20000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
        Accept: '*/*'
      }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLiveSnapshot() {
  const nowMs = Date.now();
  if (liveCache.payload && nowMs - liveCache.fetchedAt < LIVE_CACHE_TTL_MS) {
    return { ...liveCache.payload, clock: getVietnamMarketClock() };
  }

  const half = Math.ceil(SYMBOLS.length / 2);
  const batch1 = SYMBOLS.slice(0, half).join(',');
  const batch2 = SYMBOLS.slice(half).join(',');

  const [stocksJson1, stocksJson2, indexJson] = await Promise.all([
    fetchJsonWithTimeout(`https://api-finfo.vndirect.com.vn/v4/stock_prices?sort=date:desc&size=60&q=code:${batch1}`),
    fetchJsonWithTimeout(`https://api-finfo.vndirect.com.vn/v4/stock_prices?sort=date:desc&size=60&q=code:${batch2}`),
    fetchJsonWithTimeout(`https://api-finfo.vndirect.com.vn/v4/vnmarket_prices?sort=date:desc&size=5&q=code:VNINDEX`)
  ]);

  const quotes = {};
  for (const row of [...(stocksJson1.data || []), ...(stocksJson2.data || [])]) {
    if (!row.code || quotes[row.code]) continue;
    const rawClose = Number(row.adClose || row.close || 0);
    const mult = rawClose > 0 && rawClose < 1000 ? 1000 : 1;
    const ref = roundHosePrice(Number(row.basicPrice || row.close) * mult);
    const ceil = row.ceilingPrice ? roundHosePrice(Number(row.ceilingPrice) * mult) : getCeilingPrice(ref);
    const floor = row.floorPrice ? roundHosePrice(Number(row.floorPrice) * mult) : getFloorPrice(ref);
    const open = roundHosePrice(Number(row.open || row.close) * mult);
    const high = roundHosePrice(Number(row.high || row.close) * mult);
    const low = roundHosePrice(Number(row.low || row.close) * mult);
    const close = roundHosePrice(Number(row.close) * mult);
    quotes[row.code] = {
      sym: row.code,
      iso: row.date,
      dateStr: isoToVN(row.date),
      time: row.time || '',
      ref,
      ceil,
      floor,
      open,
      high: Math.max(high, open, close),
      low: Math.min(low, open, close),
      close,
      volume: Math.max(0, Math.round(Number(row.nmVolume || 0))),
      pctChange: Number(row.pctChange || 0)
    };
  }

  const vnRaw = (indexJson.data || [])[0];
  if (!vnRaw) throw new Error('Không lấy được chỉ số VN-Index live');

  const vnIndex = {
    iso: vnRaw.date,
    dateStr: isoToVN(vnRaw.date),
    time: vnRaw.time || '',
    open: +Number(vnRaw.open).toFixed(2),
    high: +Number(vnRaw.high).toFixed(2),
    low: +Number(vnRaw.low).toFixed(2),
    close: +Number(vnRaw.close).toFixed(2),
    change: +Number(vnRaw.change || 0).toFixed(2),
    chgPct: +Number(vnRaw.pctChange || 0).toFixed(4),
    volume: Math.max(0, Math.round(Number(vnRaw.nmVolume || 0))),
    advances: Number(vnRaw.advances || 0),
    declines: Number(vnRaw.declines || 0),
    noChange: Number(vnRaw.noChange || 0),
    ceilingStocks: Number(vnRaw.ceilingStocks || 0),
    floorStocks: Number(vnRaw.floorStocks || 0)
  };

  const clock = getVietnamMarketClock();
  const isOfficialEodReady = vnIndex.iso < clock.todayIso || (vnIndex.iso === clock.todayIso && clock.todayEodClosed);

  const payload = {
    source: 'HOSE Live (VNDirect)',
    fetchedAt: new Date(nowMs).toISOString(),
    clock,
    latestIso: vnIndex.iso,
    latestDateStr: vnIndex.dateStr,
    latestTime: vnIndex.time,
    isOfficialEodReady,
    vnIndex,
    quotes
  };
  liveCache = { fetchedAt: nowMs, payload };
  return payload;
}

function parseVpsLevel(raw, refPrice) {
  if (!raw || typeof raw !== 'string') return { price: 0, label: '', vol: 0 };
  const [pStr, vStr] = raw.split('|');
  const vol = Math.max(0, Math.round((Number(vStr) || 0) * 10));
  if (pStr === 'ATO' || pStr === 'ATC') {
    return { price: refPrice || 0, label: pStr, vol };
  }
  const pNum = Number(pStr);
  if (!Number.isFinite(pNum) || pNum <= 0) return { price: 0, label: '', vol: 0 };
  const mult = pNum < 1000 ? 1000 : 1;
  return { price: roundHosePrice(pNum * mult), label: '', vol };
}

async function fetchIntradayOrderBook() {
  const nowMs = Date.now();
  if (intradayCache.payload && nowMs - intradayCache.fetchedAt < INTRADAY_CACHE_TTL_MS) {
    return { ...intradayCache.payload, clock: getVietnamMarketClock() };
  }
  if (inFlightIntraday) return inFlightIntraday;

  inFlightIntraday = (async () => {
    try {
      const clock = getVietnamMarketClock();
      const [vpsRes, idxRes] = await Promise.allSettled([
        fetchJsonWithTimeout(`https://bgapidatafeed.vps.com.vn/getliststockdata/${SYMBOLS.join(',')}`, 9000),
        fetchJsonWithTimeout(`https://api-finfo.vndirect.com.vn/v4/vnmarket_prices?sort=date:desc&size=5&q=code:VNINDEX`, 9000)
      ]);

      const vnRaw = idxRes.status === 'fulfilled' ? (idxRes.value?.data || [])[0] : null;
      const vnIndex = vnRaw ? {
        iso: vnRaw.date,
        dateStr: isoToVN(vnRaw.date),
        time: vnRaw.time || clock.vnTime,
        open: +Number(vnRaw.open).toFixed(2),
        high: +Number(vnRaw.high).toFixed(2),
        low: +Number(vnRaw.low).toFixed(2),
        close: +Number(vnRaw.close).toFixed(2),
        change: +Number(vnRaw.change || 0).toFixed(2),
        chgPct: +Number(vnRaw.pctChange || 0).toFixed(4),
        volume: Math.max(0, Math.round(Number(vnRaw.nmVolume || vnRaw.accumulatedVol || 0))),
        advances: Number(vnRaw.advances || 0),
        declines: Number(vnRaw.declines || 0),
        noChange: Number(vnRaw.noChange || 0),
        ceilingStocks: Number(vnRaw.ceilingStocks || 0),
        floorStocks: Number(vnRaw.floorStocks || 0)
      } : null;

      if (vpsRes.status === 'fulfilled' && Array.isArray(vpsRes.value) && vpsRes.value.length >= 20) {
        const quotes = {};
        for (const row of vpsRes.value) {
          const sym = row.sym;
          if (!sym || !SYMBOLS.includes(sym)) continue;
          const rNum = Number(row.r || 0);
          const mult = rNum > 0 && rNum < 1000 ? 1000 : 1;
          const ref = roundHosePrice(rNum * mult);
          const ceil = Number(row.c) > 0 ? roundHosePrice(Number(row.c) * mult) : getCeilingPrice(ref);
          const floor = Number(row.f) > 0 ? roundHosePrice(Number(row.f) * mult) : getFloorPrice(ref);
          const rawLast = Number(row.lastPrice || 0);
          const lastPrice = rawLast > 0 ? roundHosePrice(rawLast * mult) : ref;
          const rawHigh = Number(row.highPrice || 0);
          const rawLow = Number(row.lowPrice || 0);
          const rawAve = Number(row.avePrice || 0);
          const high = rawHigh > 0 ? roundHosePrice(rawHigh * mult) : lastPrice;
          const low = rawLow > 0 ? roundHosePrice(rawLow * mult) : lastPrice;
          const vwap = rawAve > 0 ? roundHosePrice(rawAve * mult) : lastPrice;
          const lotVol = Math.max(0, Math.round((Number(row.lot) || 0) * 10));
          const lastVol = Math.max(0, Math.round((Number(row.lastVolume) || 0) * 10));
          const volume = lotVol > 0 ? lotVol : lastVol;

          const bids = [
            parseVpsLevel(row.g1, ref),
            parseVpsLevel(row.g2, ref),
            parseVpsLevel(row.g3, ref)
          ];
          const asks = [
            parseVpsLevel(row.g4, ref),
            parseVpsLevel(row.g5, ref),
            parseVpsLevel(row.g6, ref)
          ];

          const totalBidVol = bids.reduce((a, b) => a + b.vol, 0);
          const totalAskVol = asks.reduce((a, b) => a + b.vol, 0);
          const obi = (totalBidVol + totalAskVol) > 0
            ? +((totalBidVol / (totalBidVol + totalAskVol)) * 100).toFixed(1)
            : 50;

          const foreignBuyVol = Math.max(0, Math.round(Number(row.fBVol || 0)));
          const foreignSellVol = Math.max(0, Math.round(Number(row.fSVolume || 0)));
          const foreignNetVol = foreignBuyVol - foreignSellVol;
          const chgPct = ref > 0 ? +(((lastPrice - ref) / ref) * 100).toFixed(2) : 0;

          const bid1 = bids[0].price > 0 ? bids[0].price : lastPrice;
          const bid1Vol = bids[0].vol;
          const ask1 = asks[0].price > 0 ? asks[0].price : lastPrice;
          const ask1Vol = asks[0].vol;

          const isCeilingLocked = lastPrice >= ceil && totalAskVol === 0 && totalBidVol > 0;
          const isFloorLocked = lastPrice <= floor && totalBidVol === 0 && totalAskVol > 0;

          quotes[sym] = {
            sym,
            iso: vnIndex?.iso || clock.todayIso,
            dateStr: vnIndex?.dateStr || clock.todayVN,
            time: clock.vnTime,
            ref,
            ceil,
            floor,
            lastPrice,
            close: lastPrice,
            open: lastPrice,
            high: Math.max(high, lastPrice),
            low: Math.min(low, lastPrice),
            vwap,
            chgPct,
            volume,
            lastMatchVol: lastVol,
            bids,
            asks,
            bid1,
            bid1Vol,
            ask1,
            ask1Vol,
            totalBidVol,
            totalAskVol,
            obi,
            foreignBuyVol,
            foreignSellVol,
            foreignNetVol,
            isCeilingLocked,
            isFloorLocked
          };
        }

        const fallbackVn = vnIndex || (liveCache.payload?.vnIndex) || {
          iso: clock.todayIso,
          dateStr: clock.todayVN,
          time: clock.vnTime,
          open: 0, high: 0, low: 0, close: 0, change: 0, chgPct: 0,
          volume: 0, advances: 0, declines: 0, noChange: 0, ceilingStocks: 0, floorStocks: 0
        };

        const payload = {
          source: 'Sổ Lệnh HOSE Real-Time (VPS + VNDirect · 36 mã)',
          provider: 'VPS_ORDERBOOK',
          fetchedAt: new Date(nowMs).toISOString(),
          clock,
          vnIndex: fallbackVn,
          quotes
        };
        intradayCache = { fetchedAt: nowMs, payload };
        return payload;
      }

      // Seamless fallback to VNDirect stock_prices if VPS is temporarily unavailable
      const fallback = await fetchLiveSnapshot();
      const quotes = {};
      for (const [sym, q] of Object.entries(fallback.quotes || {})) {
        const chgPct = q.ref > 0 ? +(((q.close - q.ref) / q.ref) * 100).toFixed(2) : Number(q.pctChange || 0);
        quotes[sym] = {
          sym,
          iso: q.iso,
          dateStr: q.dateStr,
          time: q.time || clock.vnTime,
          ref: q.ref,
          ceil: q.ceil,
          floor: q.floor,
          lastPrice: q.close,
          close: q.close,
          open: q.open,
          high: q.high,
          low: q.low,
          vwap: q.close,
          chgPct,
          volume: q.volume,
          lastMatchVol: 0,
          bids: [{ price: q.close, label: '', vol: 0 }, { price: 0, label: '', vol: 0 }, { price: 0, label: '', vol: 0 }],
          asks: [{ price: q.close, label: '', vol: 0 }, { price: 0, label: '', vol: 0 }, { price: 0, label: '', vol: 0 }],
          bid1: q.close,
          bid1Vol: 0,
          ask1: q.close,
          ask1Vol: 0,
          totalBidVol: 0,
          totalAskVol: 0,
          obi: 50,
          foreignBuyVol: 0,
          foreignSellVol: 0,
          foreignNetVol: 0,
          isCeilingLocked: false,
          isFloorLocked: false
        };
      }
      const payload = {
        source: 'HOSE Live Fallback (VNDirect · 36 mã)',
        provider: 'VNDIRECT_FALLBACK',
        fetchedAt: new Date(nowMs).toISOString(),
        clock,
        vnIndex: fallback.vnIndex,
        quotes
      };
      intradayCache = { fetchedAt: nowMs, payload };
      return payload;
    } finally {
      inFlightIntraday = null;
    }
  })();

  return inFlightIntraday;
}

async function fetchFinfoVnIndexHistory(size = HISTORY_FETCH_SIZE) {
  const j = await fetchJsonWithTimeout(
    `https://api-finfo.vndirect.com.vn/v4/vnmarket_prices?sort=date:desc&size=${size}&q=code:VNINDEX`,
    22000
  );
  const rows = Array.isArray(j.data) ? j.data : [];
  if (rows.length < 60) throw new Error('Insufficient VNINDEX rows from api-finfo');

  const byIso = new Map();
  let newestRaw = null;
  for (const row of rows) {
    if (!row.date) continue;
    if (!newestRaw) newestRaw = row;
    byIso.set(row.date, {
      iso: row.date,
      dateStr: isoToVN(row.date),
      open: +Number(row.open).toFixed(2),
      high: +Number(row.high).toFixed(2),
      low: +Number(row.low).toFixed(2),
      close: +Number(row.close).toFixed(2),
      volume: Math.max(0, Math.round(Number(row.nmVolume || 0))),
      chgPctRaw: Number(row.pctChange)
    });
  }
  return { byIso, newestRaw };
}

async function fetchFinfoStockHistory(sym, size = HISTORY_FETCH_SIZE) {
  const j = await fetchJsonWithTimeout(
    `https://api-finfo.vndirect.com.vn/v4/stock_prices?sort=date:desc&size=${size}&q=code:${encodeURIComponent(sym)}`,
    22000
  );
  const rows = Array.isArray(j.data) ? j.data : [];
  const byIso = new Map();
  for (const row of rows) {
    if (!row.date) continue;
    const cRaw = Number(row.adClose || row.close || 0);
    if (!cRaw) continue;
    const mult = cRaw < 1000 ? 1000 : 1;
    const o = roundHosePrice(Number(row.adOpen || row.open || cRaw) * mult);
    const h = roundHosePrice(Number(row.adHigh || row.high || cRaw) * mult);
    const l = roundHosePrice(Number(row.adLow || row.low || cRaw) * mult);
    const c = roundHosePrice(cRaw * mult);
    byIso.set(row.date, {
      iso: row.date,
      dateStr: isoToVN(row.date),
      open: o,
      high: Math.max(h, o, c),
      low: Math.min(l, o, c),
      close: c,
      volume: Math.max(0, Math.round(Number(row.nmVolume || 0))),
      basicPriceRaw: row.basicPrice ? roundHosePrice(Number(row.basicPrice) * mult) : null,
      ceilingRaw: row.ceilingPrice ? roundHosePrice(Number(row.ceilingPrice) * mult) : null,
      floorRaw: row.floorPrice ? roundHosePrice(Number(row.floorPrice) * mult) : null
    });
  }
  return byIso;
}

async function runPool(items, concurrency, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await fn(items[idx], idx);
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

async function fetchFullRealHistory(forceRefresh = false) {
  const nowMs = Date.now();
  if (!forceRefresh && historyCache.payload && nowMs - historyCache.fetchedAt < HISTORY_CACHE_TTL_MS) {
    return historyCache.payload;
  }
  if (inFlightHistory) return inFlightHistory;

  inFlightHistory = (async () => {
    try {
      const [vnData, stockMaps] = await Promise.all([
        fetchFinfoVnIndexHistory(HISTORY_FETCH_SIZE),
        runPool(SYMBOLS, 18, (s) => fetchFinfoStockHistory(s, HISTORY_FETCH_SIZE))
      ]);

      const mapBySym = new Map();
      SYMBOLS.forEach((s, idx) => mapBySym.set(s, stockMaps[idx]));

      const sortedIsos = Array.from(vnData.byIso.keys()).sort();
      const vnSeries = [];
      for (let i = 0; i < sortedIsos.length; i++) {
        const bar = vnData.byIso.get(sortedIsos[i]);
        const prevClose = i > 0 ? vnSeries[i - 1].close : bar.open;
        const chgPct = Number.isFinite(bar.chgPctRaw)
          ? +bar.chgPctRaw.toFixed(4)
          : (prevClose > 0 ? +(((bar.close - prevClose) / prevClose) * 100).toFixed(4) : 0);
        vnSeries.push({
          iso: bar.iso,
          dateStr: bar.dateStr,
          open: bar.open,
          high: bar.high,
          low: bar.low,
          close: bar.close,
          volume: bar.volume,
          chgPct
        });
      }

      const lastIso = sortedIsos[sortedIsos.length - 1];
      const stocks = {};
      for (const sym of SYMBOLS) {
        const sMap = mapBySym.get(sym);
        const arr = [];
        for (let i = 0; i < sortedIsos.length; i++) {
          const iso = sortedIsos[i];
          const raw = sMap.get(iso);
          const prevClose = i > 0 ? arr[i - 1].close : (raw ? raw.open : 20000);
          if (raw) {
            const isLatest = iso === lastIso;
            const ref = (isLatest && raw.basicPriceRaw) ? raw.basicPriceRaw : prevClose;
            arr.push({
              iso: raw.iso,
              dateStr: raw.dateStr,
              ref,
              ceil: (isLatest && raw.ceilingRaw) ? raw.ceilingRaw : getCeilingPrice(ref),
              floor: (isLatest && raw.floorRaw) ? raw.floorRaw : getFloorPrice(ref),
              open: raw.open,
              high: raw.high,
              low: raw.low,
              close: raw.close,
              volume: raw.volume
            });
          } else {
            arr.push({
              iso,
              dateStr: vnSeries[i].dateStr,
              ref: prevClose,
              ceil: getCeilingPrice(prevClose),
              floor: getFloorPrice(prevClose),
              open: prevClose,
              high: prevClose,
              low: prevClose,
              close: prevClose,
              volume: 0
            });
          }
        }
        stocks[sym] = arr;
      }

      const clock = getVietnamMarketClock();
      const vnRaw = vnData.newestRaw;
      const latestIso = vnRaw?.date || lastIso;
      const isOfficialEodReady = latestIso < clock.todayIso || (latestIso === clock.todayIso && clock.todayEodClosed);

      const payload = {
        source: 'HOSE Realtime & History (VNDirect · 36 mã)',
        totalBars: vnSeries.length,
        vnSeries,
        stocks,
        liveMeta: {
          clock,
          latestIso,
          latestDateStr: isoToVN(latestIso),
          latestTime: vnRaw?.time || '',
          isOfficialEodReady,
          breadth: {
            advances: Number(vnRaw?.advances || 0),
            declines: Number(vnRaw?.declines || 0),
            noChange: Number(vnRaw?.noChange || 0),
            ceilingStocks: Number(vnRaw?.ceilingStocks || 0),
            floorStocks: Number(vnRaw?.floorStocks || 0)
          }
        }
      };
      historyCache = { fetchedAt: Date.now(), payload };
      return payload;
    } finally {
      inFlightHistory = null;
    }
  })();

  return inFlightHistory;
}

const app = express();
app.disable('x-powered-by');

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'vnquant-pro', tickers: SYMBOLS.length, clock: getVietnamMarketClock() });
});

app.get('/api/market-live', async (_req, res) => {
  try {
    const live = await fetchLiveSnapshot();
    res.setHeader('Cache-Control', 'no-store');
    res.json(live);
  } catch (err) {
    console.error('Live market fetch error:', err?.message || err);
    res.status(502).json({
      error: 'Không thể lấy giá live sàn HOSE lúc này.',
      detail: err?.message || String(err)
    });
  }
});

app.get('/api/intraday-live', async (_req, res) => {
  try {
    const data = await fetchIntradayOrderBook();
    res.setHeader('Cache-Control', 'no-store');
    res.json(data);
  } catch (err) {
    console.error('Intraday live fetch error:', err?.message || err);
    res.status(502).json({
      error: 'Không thể lấy sổ lệnh trực tuyến sàn HOSE lúc này.',
      detail: err?.message || String(err)
    });
  }
});

app.get('/api/market-history', async (req, res) => {
  try {
    const reqDays = parseInt(String(req.query.days || '120'), 10);
    const days = Number.isFinite(reqDays) ? Math.max(10, Math.min(500, reqDays)) : 120;
    const full = await fetchFullRealHistory(false);
    const totalNeeded = Math.min(full.totalBars, WARMUP_BARS + days + 1);
    const sliceStart = Math.max(0, full.totalBars - totalNeeded);

    const vnSlice = full.vnSeries.slice(sliceStart);
    const stocksSlice = {};
    for (const sym of SYMBOLS) {
      stocksSlice[sym] = full.stocks[sym].slice(sliceStart);
    }
    const actualWarmup = Math.min(WARMUP_BARS, Math.max(55, vnSlice.length - days - 1));
    const tradingDays = Math.max(1, vnSlice.length - actualWarmup - 1);

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      source: full.source,
      warmupCount: actualWarmup,
      tradingDays,
      startDate: vnSlice[actualWarmup]?.dateStr || vnSlice[0].dateStr,
      endDate: vnSlice[vnSlice.length - 1]?.dateStr || '',
      endIso: vnSlice[vnSlice.length - 1]?.iso || '',
      liveMeta: full.liveMeta,
      vnIndex: vnSlice,
      stocks: stocksSlice
    });
  } catch (err) {
    console.error('Market history fetch error:', err?.message || err);
    res.status(502).json({
      error: 'Không thể tải dữ liệu lịch sử sàn HOSE lúc này.',
      detail: err?.message || String(err)
    });
  }
});

app.use('/assets', express.static(path.join(distDir, 'assets'), {
  maxAge: '1y',
  immutable: true,
}));

app.use(express.static(distDir, {
  index: false,
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    }
  }
}));

app.get(['/live', '/live/*'], (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.sendFile(path.join(distDir, 'live.html'));
});

app.get('*', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.sendFile(path.join(distDir, 'index.html'));
});

const port = Number(process.env.PORT) || 8080;
const host = process.env.HOST || (
  process.env.K_SERVICE || process.env.RENDER || process.env.NODE_ENV === 'production'
    ? '0.0.0.0'
    : '127.0.0.1'
);

app.listen(port, host, () => {
  console.log(`VNQuant Pro server listening at http://localhost:${port}`);
  // Pre-warm 36-stock 2-year history cache in background on boot
  fetchFullRealHistory(false).catch((err) => console.warn('Warm-up skipped:', err?.message));
});
