// =========================================================================
// VNQuant Pro — TradingView lightweight-charts v5 Wrappers
// =========================================================================
import {
  createChart,
  createSeriesMarkers,
  CandlestickSeries,
  LineSeries,
  AreaSeries,
  HistogramSeries,
  ColorType,
  LineStyle,
  CrosshairMode
} from 'lightweight-charts';

function getThemeColors() {
  const isLight = document.documentElement.classList.contains('light');
  return {
    isLight,
    bg: isLight ? '#ffffff' : '#121b28',
    text: isLight ? '#475569' : '#94a3b8',
    grid: isLight ? 'rgba(148,163,184,0.18)' : 'rgba(148,163,184,0.10)',
    border: isLight ? '#cbd5e1' : '#233044',
    up: isLight ? '#059669' : '#10b981',
    down: isLight ? '#dc2626' : '#ef4444',
    ref: isLight ? '#ca8a04' : '#eab308',
    primary: isLight ? '#1d4ed8' : '#3b82f6',
    cyan: isLight ? '#0891b2' : '#06b6d4',
    amber: isLight ? '#d97706' : '#f59e0b',
    purple: isLight ? '#7e22ce' : '#a855f7',
    pink: isLight ? '#db2777' : '#ec4899'
  };
}

function toChartDate(barOrStr, fallbackIdx = 0) {
  if (typeof barOrStr === 'object' && barOrStr !== null) {
    if (barOrStr.iso && /^\d{4}-\d{2}-\d{2}$/.test(barOrStr.iso)) return barOrStr.iso;
    barOrStr = barOrStr.dateStr;
  }
  const s = String(barOrStr || '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (s.includes('/')) {
    const [dd, mm, yyyy] = s.split('/');
    if (yyyy && mm && dd) {
      return `${yyyy.padStart(4, '0')}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
    }
  }
  // Fallback sequential synthetic date so lightweight-charts never crashes
  const d = new Date(Date.UTC(2025, 0, 1 + fallbackIdx));
  return d.toISOString().slice(0, 10);
}

function dedupSortByTime(rows) {
  const byTime = new Map();
  for (const r of rows) byTime.set(r.time, r);
  return [...byTime.values()].sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
}

function makeBaseOptions(container, theme, height) {
  return {
    width: Math.max(container.clientWidth || 600, 260),
    height: height || container.clientHeight || 300,
    layout: {
      background: { type: ColorType.Solid, color: theme.bg },
      textColor: theme.text,
      fontSize: 11,
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif'
    },
    grid: {
      vertLines: { color: theme.grid },
      horzLines: { color: theme.grid }
    },
    crosshair: {
      mode: CrosshairMode.Normal,
      vertLine: { labelBackgroundColor: theme.isLight ? '#334155' : '#1e293b' },
      horzLine: { labelBackgroundColor: theme.isLight ? '#334155' : '#1e293b' }
    },
    rightPriceScale: {
      borderColor: theme.border
    },
    timeScale: {
      borderColor: theme.border,
      timeVisible: false
    }
  };
}

function attachResizeObserver(container, chart) {
  const ro = new ResizeObserver(() => {
    if (container.clientWidth > 0 && container.clientHeight > 0) {
      chart.applyOptions({ width: container.clientWidth });
    }
  });
  ro.observe(container);
  return ro;
}

// =========================================================================
// 1. MULTI-LINE EQUITY CURVE (Bot vs VN-Index vs Buy-Hold EW36 vs Bank 5.5%)
// =========================================================================
export function renderEquityChart(container, legendEl, dailyLog, benchmarks, extraSeries = []) {
  if (!container) return null;
  container.innerHTML = '';
  if (!dailyLog || dailyLog.length < 1) return null;

  const theme = getThemeColors();
  const chart = createChart(container, makeBaseOptions(container, theme, container.clientHeight || 310));
  chart.priceScale('right').applyOptions({ scaleMargins: { top: 0.08, bottom: 0.08 } });

  const botSeries = chart.addSeries(AreaSeries, {
    lineColor: theme.primary,
    topColor: theme.isLight ? 'rgba(29,78,216,0.18)' : 'rgba(59,130,246,0.22)',
    bottomColor: 'rgba(59,130,246,0.01)',
    lineWidth: 2,
    title: 'Bot NAV',
    priceFormat: { type: 'custom', formatter: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%` }
  });

  const vnSeries = chart.addSeries(LineSeries, {
    color: theme.ref,
    lineWidth: 1.5,
    title: 'VN-Index',
    priceFormat: { type: 'custom', formatter: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%` }
  });

  const ewSeries = chart.addSeries(LineSeries, {
    color: theme.purple,
    lineWidth: 1.5,
    lineStyle: LineStyle.Dashed,
    title: 'BH 36 mã',
    priceFormat: { type: 'custom', formatter: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%` }
  });

  const bankSeries = chart.addSeries(LineSeries, {
    color: theme.up,
    lineWidth: 1.2,
    lineStyle: LineStyle.Dotted,
    title: 'NH 5.5%',
    priceFormat: { type: 'custom', formatter: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%` }
  });

  const botData = dedupSortByTime(dailyLog.map((d, i) => ({
    time: toChartDate(d, i),
    value: +Number(d.cumPct || 0).toFixed(3)
  })));
  const vnData = dedupSortByTime(dailyLog.map((d, i) => ({
    time: toChartDate(d, i),
    value: +Number(benchmarks?.vnPct?.[i] ?? 0).toFixed(3)
  })));
  const ewData = dedupSortByTime(dailyLog.map((d, i) => ({
    time: toChartDate(d, i),
    value: +Number(benchmarks?.ew36Pct?.[i] ?? 0).toFixed(3)
  })));
  const bankData = dedupSortByTime(dailyLog.map((d, i) => ({
    time: toChartDate(d, i),
    value: +Number(benchmarks?.bankPct?.[i] ?? 0).toFixed(3)
  })));

  botSeries.setData(botData);
  vnSeries.setData(vnData);
  ewSeries.setData(ewData);
  bankSeries.setData(bankData);

  const extraRefs = [];
  for (const es of extraSeries) {
    const s = chart.addSeries(LineSeries, {
      color: es.color || theme.cyan,
      lineWidth: es.width || 1.5,
      lineStyle: es.dashed ? LineStyle.Dashed : LineStyle.Solid,
      title: es.title || ''
    });
    const d = dedupSortByTime(es.data.map((pt, idx) => ({
      time: toChartDate(pt, idx),
      value: +Number(pt.value || 0).toFixed(3)
    })));
    s.setData(d);
    extraRefs.push({ title: es.title, color: es.color || theme.cyan, series: s, last: d[d.length - 1]?.value ?? 0 });
  }

  chart.timeScale().fitContent();

  const updateLegend = (param) => {
    if (!legendEl) return;
    const fmt = (v) => `${v >= 0 ? '+' : ''}${Number(v || 0).toFixed(2)}%`;
    const bVal = param?.seriesData?.get(botSeries)?.value ?? botData[botData.length - 1]?.value ?? 0;
    const vVal = param?.seriesData?.get(vnSeries)?.value ?? vnData[vnData.length - 1]?.value ?? 0;
    const eVal = param?.seriesData?.get(ewSeries)?.value ?? ewData[ewData.length - 1]?.value ?? 0;
    const kVal = param?.seriesData?.get(bankSeries)?.value ?? bankData[bankData.length - 1]?.value ?? 0;
    let html = `
      <span style="color:${theme.primary}">Bot: ${fmt(bVal)}</span>
      <span style="color:${theme.ref}">VN-Index: ${fmt(vVal)}</span>
      <span style="color:${theme.purple}">BH EW36: ${fmt(eVal)}</span>
      <span style="color:${theme.up}">NH 5.5%: ${fmt(kVal)}</span>
    `;
    for (const ref of extraRefs) {
      const val = param?.seriesData?.get(ref.series)?.value ?? ref.last;
      html += `<span style="color:${ref.color}">${ref.title}: ${fmt(val)}</span>`;
    }
    legendEl.innerHTML = html;
  };
  updateLegend(null);
  chart.subscribeCrosshairMove(updateLegend);

  const ro = attachResizeObserver(container, chart);
  return { destroy: () => { ro.disconnect(); chart.remove(); } };
}

// =========================================================================
// 2. STOCK CANDLESTICK + MA20/MA50 + BOLLINGER + VOLUME + MARKERS + RSI/MACD
// =========================================================================
export function renderStockChart(mainEl, subEl, legendEl, subLegendEl, bars, ind, trades, subMode = 'rsi') {
  if (!mainEl) return null;
  mainEl.innerHTML = '';
  if (subEl) subEl.innerHTML = '';
  if (!bars || !bars.length || !ind) return null;

  const theme = getThemeColors();
  const chart = createChart(mainEl, makeBaseOptions(mainEl, theme, mainEl.clientHeight || 360));
  chart.priceScale('right').applyOptions({ scaleMargins: { top: 0.08, bottom: 0.24 } });

  const candleSeries = chart.addSeries(CandlestickSeries, {
    upColor: theme.up,
    downColor: theme.down,
    borderUpColor: theme.up,
    borderDownColor: theme.down,
    wickUpColor: theme.up,
    wickDownColor: theme.down,
    priceFormat: { type: 'price', precision: 0, minMove: 10 }
  });

  const volSeries = chart.addSeries(HistogramSeries, {
    priceFormat: { type: 'volume' },
    priceScaleId: ''
  });
  volSeries.priceScale().applyOptions({ scaleMargins: { top: 0.80, bottom: 0 } });

  const ma20Series = chart.addSeries(LineSeries, { color: theme.amber, lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false });
  const ma50Series = chart.addSeries(LineSeries, { color: theme.purple, lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false });
  const bbUpSeries = chart.addSeries(LineSeries, { color: 'rgba(6,182,212,0.55)', lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false });
  const bbLoSeries = chart.addSeries(LineSeries, { color: 'rgba(6,182,212,0.55)', lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false });

  const start = ind.sliceStart || 0;
  const subBars = bars.slice(start);
  const candles = [];
  const vols = [];
  const ma20Data = [];
  const ma50Data = [];
  const bbUpData = [];
  const bbLoData = [];
  const rsiData = [];
  const macdLineData = [];
  const macdSigData = [];
  const macdHistData = [];

  for (let i = 0; i < subBars.length; i++) {
    const b = subBars[i];
    const time = toChartDate(b, start + i);
    candles.push({ time, open: b.open, high: b.high, low: b.low, close: b.close });
    vols.push({
      time,
      value: b.volume || 0,
      color: b.close >= b.open ? 'rgba(16,185,129,0.38)' : 'rgba(239,68,68,0.38)'
    });
    if (ind.ma20?.[i] !== null && ind.ma20?.[i] !== undefined) ma20Data.push({ time, value: Math.round(ind.ma20[i]) });
    if (ind.ma50?.[i] !== null && ind.ma50?.[i] !== undefined) ma50Data.push({ time, value: Math.round(ind.ma50[i]) });
    if (ind.bb?.upper?.[i] !== null && ind.bb?.upper?.[i] !== undefined) bbUpData.push({ time, value: Math.round(ind.bb.upper[i]) });
    if (ind.bb?.lower?.[i] !== null && ind.bb?.lower?.[i] !== undefined) bbLoData.push({ time, value: Math.round(ind.bb.lower[i]) });
    if (ind.rsi14?.[i] !== null && ind.rsi14?.[i] !== undefined) rsiData.push({ time, value: +ind.rsi14[i].toFixed(2) });
    if (ind.macd?.macdLine?.[i] !== null && ind.macd?.macdLine?.[i] !== undefined) macdLineData.push({ time, value: +ind.macd.macdLine[i].toFixed(1) });
    if (ind.macd?.signal?.[i] !== null && ind.macd?.signal?.[i] !== undefined) macdSigData.push({ time, value: +ind.macd.signal[i].toFixed(1) });
    if (ind.macd?.hist?.[i] !== null && ind.macd?.hist?.[i] !== undefined) {
      const hv = +ind.macd.hist[i].toFixed(1);
      macdHistData.push({ time, value: hv, color: hv >= 0 ? 'rgba(16,185,129,0.65)' : 'rgba(239,68,68,0.65)' });
    }
  }

  candleSeries.setData(dedupSortByTime(candles));
  volSeries.setData(dedupSortByTime(vols));
  ma20Series.setData(dedupSortByTime(ma20Data));
  ma50Series.setData(dedupSortByTime(ma50Data));
  bbUpSeries.setData(dedupSortByTime(bbUpData));
  bbLoSeries.setData(dedupSortByTime(bbLoData));

  // Trade markers
  const validDates = new Set(candles.map((c) => c.time));
  const markers = [];
  for (const t of (trades || [])) {
    const time = toChartDate(t.dateStr);
    if (!validDates.has(time)) continue;
    markers.push({
      time,
      position: t.side === 'BUY' ? 'belowBar' : 'aboveBar',
      color: t.side === 'BUY' ? theme.up : theme.down,
      shape: t.side === 'BUY' ? 'arrowUp' : 'arrowDown',
      text: t.side === 'BUY' ? 'M' : 'B'
    });
  }
  markers.sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
  if (markers.length) {
    createSeriesMarkers(candleSeries, markers);
  }

  // Sub-chart (RSI or MACD)
  let subChart = null;
  let subRo = null;
  if (subEl) {
    subChart = createChart(subEl, {
      ...makeBaseOptions(subEl, theme, subEl.clientHeight || 150),
      timeScale: { borderColor: theme.border, timeVisible: false }
    });
    if (subMode === 'macd') {
      const histS = subChart.addSeries(HistogramSeries, { priceLineVisible: false });
      const mlS = subChart.addSeries(LineSeries, { color: theme.primary, lineWidth: 1.5, priceLineVisible: false });
      const msS = subChart.addSeries(LineSeries, { color: theme.amber, lineWidth: 1.3, priceLineVisible: false });
      histS.setData(dedupSortByTime(macdHistData));
      mlS.setData(dedupSortByTime(macdLineData));
      msS.setData(dedupSortByTime(macdSigData));
      if (subLegendEl) {
        const lastM = macdLineData[macdLineData.length - 1]?.value ?? 0;
        const lastS = macdSigData[macdSigData.length - 1]?.value ?? 0;
        const lastH = macdHistData[macdHistData.length - 1]?.value ?? 0;
        subLegendEl.innerHTML = `<span style="color:${theme.primary}">MACD: ${lastM.toFixed(1)}</span><span style="color:${theme.amber}">Signal: ${lastS.toFixed(1)}</span><span style="color:${lastH >= 0 ? theme.up : theme.down}">Hist: ${lastH.toFixed(1)}</span>`;
      }
    } else {
      const rsiS = subChart.addSeries(LineSeries, { color: theme.cyan, lineWidth: 1.8, priceLineVisible: false });
      const dRsi = dedupSortByTime(rsiData);
      rsiS.setData(dRsi);
      rsiS.createPriceLine({ price: 70, color: theme.down, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: '70' });
      rsiS.createPriceLine({ price: 50, color: theme.text, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false });
      rsiS.createPriceLine({ price: 30, color: theme.up, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: '30' });
      if (subLegendEl) {
        const lastR = dRsi[dRsi.length - 1]?.value ?? 50;
        subLegendEl.innerHTML = `<span style="color:${theme.cyan}">RSI(14): ${lastR.toFixed(1)}</span><span style="color:${theme.down}">70 quá mua</span><span style="color:${theme.up}">30 quá bán</span>`;
      }
    }

    // Sync visible logical ranges between main & sub chart
    let syncing = false;
    chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      if (syncing || !range) return;
      syncing = true;
      subChart.timeScale().setVisibleLogicalRange(range);
      syncing = false;
    });
    subChart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      if (syncing || !range) return;
      syncing = true;
      chart.timeScale().setVisibleLogicalRange(range);
      syncing = false;
    });
    subChart.timeScale().fitContent();
    subRo = attachResizeObserver(subEl, subChart);
  }

  chart.timeScale().fitContent();

  const updateLegend = (param) => {
    if (!legendEl) return;
    const c = param?.seriesData?.get(candleSeries) || candles[candles.length - 1];
    const m20 = param?.seriesData?.get(ma20Series)?.value ?? ma20Data[ma20Data.length - 1]?.value;
    const m50 = param?.seriesData?.get(ma50Series)?.value ?? ma50Data[ma50Data.length - 1]?.value;
    const fmt = (v) => (v !== undefined && v !== null ? Math.round(v).toLocaleString('vi-VN') : '--');
    legendEl.innerHTML = `
      <span>O:${fmt(c?.open)} H:${fmt(c?.high)} L:${fmt(c?.low)} <b style="color:${(c?.close ?? 0) >= (c?.open ?? 0) ? theme.up : theme.down}">C:${fmt(c?.close)}</b></span>
      <span style="color:${theme.amber}">MA20:${fmt(m20)}</span>
      <span style="color:${theme.purple}">MA50:${fmt(m50)}</span>
      <span style="color:${theme.cyan}">BB(20,2)</span>
    `;
  };
  updateLegend(null);
  chart.subscribeCrosshairMove(updateLegend);

  const ro = attachResizeObserver(mainEl, chart);
  return {
    destroy: () => {
      ro.disconnect();
      chart.remove();
      if (subRo) subRo.disconnect();
      if (subChart) subChart.remove();
    }
  };
}

// =========================================================================
// 3. UNDERWATER DRAWDOWN CHART
// =========================================================================
export function renderUnderwaterChart(container, underwater) {
  if (!container) return null;
  container.innerHTML = '';
  if (!underwater || underwater.length < 2) return null;
  const theme = getThemeColors();
  const chart = createChart(container, makeBaseOptions(container, theme, container.clientHeight || 210));
  const area = chart.addSeries(AreaSeries, {
    lineColor: theme.down,
    topColor: 'rgba(239,68,68,0.03)',
    bottomColor: theme.isLight ? 'rgba(220,38,38,0.28)' : 'rgba(239,68,68,0.34)',
    lineWidth: 1.6,
    baseValue: { type: 'price', price: 0 },
    priceFormat: { type: 'custom', formatter: (v) => `${v.toFixed(1)}%` }
  });
  area.setData(dedupSortByTime(underwater.map((u, i) => ({ time: toChartDate(u.dateStr, i), value: u.dd }))));
  chart.timeScale().fitContent();
  const ro = attachResizeObserver(container, chart);
  return { destroy: () => { ro.disconnect(); chart.remove(); } };
}

// =========================================================================
// 4. ROLLING SHARPE & BETA CHART
// =========================================================================
export function renderRollingChart(container, rolling) {
  if (!container) return null;
  container.innerHTML = '';
  if (!rolling || rolling.length < 3) {
    container.innerHTML = '<div class="muted" style="padding:36px;text-align:center;">Cần tối thiểu 30 phiên để vẽ Rolling Sharpe & Beta.</div>';
    return null;
  }
  const theme = getThemeColors();
  const chart = createChart(container, makeBaseOptions(container, theme, container.clientHeight || 210));
  const sharpeS = chart.addSeries(LineSeries, { color: theme.primary, lineWidth: 1.8, title: 'Rolling Sharpe' });
  const betaS = chart.addSeries(LineSeries, { color: theme.amber, lineWidth: 1.5, lineStyle: LineStyle.Dashed, title: 'Rolling Beta' });
  sharpeS.createPriceLine({ price: 0, color: theme.text, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false });
  sharpeS.setData(dedupSortByTime(rolling.map((r, i) => ({ time: toChartDate(r.dateStr, i), value: r.sharpe }))));
  betaS.setData(dedupSortByTime(rolling.map((r, i) => ({ time: toChartDate(r.dateStr, i), value: r.beta }))));
  chart.timeScale().fitContent();
  const ro = attachResizeObserver(container, chart);
  return { destroy: () => { ro.disconnect(); chart.remove(); } };
}

// =========================================================================
// 5. DAILY P&L BAR CHART
// =========================================================================
export function renderDailyPnlChart(container, dailyLog) {
  if (!container) return null;
  container.innerHTML = '';
  if (!dailyLog || dailyLog.length < 2) return null;
  const theme = getThemeColors();
  const chart = createChart(container, makeBaseOptions(container, theme, container.clientHeight || 210));
  const hist = chart.addSeries(HistogramSeries, {
    priceFormat: { type: 'custom', formatter: (v) => `${(v / 1e6).toFixed(1)}tr` }
  });
  hist.setData(dedupSortByTime(dailyLog.slice(1).map((d, i) => ({
    time: toChartDate(d, i + 1),
    value: Math.round(d.dailyPnL || 0),
    color: (d.dailyPnL || 0) >= 0 ? theme.up : theme.down
  }))));
  chart.timeScale().fitContent();
  const ro = attachResizeObserver(container, chart);
  return { destroy: () => { ro.disconnect(); chart.remove(); } };
}

// =========================================================================
// 6. STRATEGY COMPARISON MULTI-LINE CHART
// =========================================================================
export function renderStrategyCompareChart(container, legendEl, runs, vnLog) {
  if (!container) return null;
  container.innerHTML = '';
  if (!runs || !runs.length) return null;
  const theme = getThemeColors();
  const palette = [theme.primary, theme.up, theme.cyan, theme.purple, theme.pink, '#f97316', '#94a3b8'];
  const chart = createChart(container, makeBaseOptions(container, theme, container.clientHeight || 320));

  const refs = [];
  if (vnLog && vnLog.length) {
    const baseVn = vnLog[0].vnIndex || 1;
    const vnS = chart.addSeries(LineSeries, {
      color: theme.ref,
      lineWidth: 1.5,
      lineStyle: LineStyle.Dashed,
      title: 'VN-Index',
      priceFormat: { type: 'custom', formatter: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%` }
    });
    const d = dedupSortByTime(vnLog.map((x, i) => ({ time: toChartDate(x, i), value: +(((x.vnIndex / baseVn) - 1) * 100).toFixed(2) })));
    vnS.setData(d);
    refs.push({ label: 'VN-Index', color: theme.ref, series: vnS, last: d[d.length - 1]?.value ?? 0 });
  }

  runs.forEach((run, idx) => {
    const color = palette[idx % palette.length];
    const s = chart.addSeries(LineSeries, {
      color,
      lineWidth: idx === 0 ? 2.4 : 1.7,
      title: run.shortName,
      priceFormat: { type: 'custom', formatter: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%` }
    });
    const d = dedupSortByTime(run.curve.map((x, i) => ({ time: toChartDate(x.dateStr, i), value: +Number(x.cumPct || 0).toFixed(2) })));
    s.setData(d);
    refs.push({ label: run.shortName, color, series: s, last: d[d.length - 1]?.value ?? 0 });
  });

  chart.timeScale().fitContent();
  if (legendEl) {
    legendEl.innerHTML = refs.map((r) => `<span style="color:${r.color}">${r.label}: ${r.last >= 0 ? '+' : ''}${r.last.toFixed(1)}%</span>`).join('');
  }
  const ro = attachResizeObserver(container, chart);
  return { destroy: () => { ro.disconnect(); chart.remove(); } };
}

// =========================================================================
// 7. INTRADAY LIVE CHART (NAV % vs VN-Index % with Trade Markers)
// =========================================================================
export function renderIntradayChart(container, legendEl, snapshots) {
  if (!container) return null;
  container.innerHTML = '';
  if (!snapshots || snapshots.length < 1) return null;

  const theme = getThemeColors();
  const chart = createChart(container, {
    ...makeBaseOptions(container, theme, container.clientHeight || 290),
    timeScale: { borderColor: theme.border, timeVisible: true, secondsVisible: false }
  });

  const navSeries = chart.addSeries(AreaSeries, {
    lineColor: theme.up,
    topColor: 'rgba(16,185,129,0.22)',
    bottomColor: 'rgba(16,185,129,0.01)',
    lineWidth: 2,
    title: 'LIVE NAV%',
    priceFormat: { type: 'custom', formatter: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%` }
  });
  const vnSeries = chart.addSeries(LineSeries, {
    color: theme.ref,
    lineWidth: 1.5,
    lineStyle: LineStyle.Dashed,
    title: 'VN-Index%',
    priceFormat: { type: 'custom', formatter: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%` }
  });

  // Build strictly ascending Unix timestamps
  let lastTs = 0;
  const navData = [];
  const vnData = [];
  const markers = [];
  for (let i = 0; i < snapshots.length; i++) {
    const s = snapshots[i];
    const parsed = s.createdAt ? Math.floor(new Date(s.createdAt).getTime() / 1000) : Math.floor(Date.now() / 1000) - (snapshots.length - i) * 30;
    const ts = parsed > lastTs ? parsed : lastTs + 1;
    lastTs = ts;
    navData.push({ time: ts, value: +Number(s.cumPct || 0).toFixed(3) });
    vnData.push({ time: ts, value: +Number(s.vnChgPct || 0).toFixed(3) });
    if ((s.tradesCount || 0) > 0) {
      markers.push({
        time: ts,
        position: 'aboveBar',
        color: theme.amber,
        shape: 'circle',
        text: `${s.tradesCount}`
      });
    }
  }

  navSeries.setData(navData);
  vnSeries.setData(vnData);
  if (markers.length) createSeriesMarkers(navSeries, markers);
  chart.timeScale().fitContent();

  const updateLegend = (param) => {
    if (!legendEl) return;
    const nv = param?.seriesData?.get(navSeries)?.value ?? navData[navData.length - 1]?.value ?? 0;
    const vv = param?.seriesData?.get(vnSeries)?.value ?? vnData[vnData.length - 1]?.value ?? 0;
    const fmt = (v) => `${v >= 0 ? '+' : ''}${Number(v).toFixed(2)}%`;
    legendEl.innerHTML = `<span style="color:${theme.up}">LIVE NAV: ${fmt(nv)}</span><span style="color:${theme.ref}">VN-Index: ${fmt(vv)}</span>`;
  };
  updateLegend(null);
  chart.subscribeCrosshairMove(updateLegend);

  const ro = attachResizeObserver(container, chart);
  return { destroy: () => { ro.disconnect(); chart.remove(); } };
}
