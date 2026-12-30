"use client";

import { useId, useState } from "react";
import { useAnalytics } from "./use-analytics";
import { object } from "@/features/trading/api";
import styles from "./analytics.module.css";

const transactionRanges = ["24H", "7D", "30D", "90D", "1Y", "ALL"] as const;

function useDatePicker(preset:string) {
  const [calendar, setCalendar] = useState(false);
  const [custom, setCustom] = useState<{from:string; to:string}>();
  const today = new Date().toISOString().slice(0,10);
  const [from,setFrom] = useState(today);
  const [to,setTo] = useState(today);
  const label = custom ? custom.from + " – " + custom.to + " UTC" : undefined;
  return {custom,label,query:custom ? new URLSearchParams(custom).toString() : "range="+preset,
    clear:() => {setCalendar(false); setCustom(undefined);},
    button:<button type="button" aria-expanded={calendar} aria-pressed={!!custom} aria-label="Custom date range" title={label ?? "Custom date range"} onClick={() => setCalendar(!calendar)}><ChartIcon kind="calendar" /></button>,
    form:<>{calendar && <form className={styles.dateRange} onSubmit={event => {
      event.preventDefault();
      setCustom({from,to}); setCalendar(false);
    }}>
      <label>From (UTC)<input required type="date" value={from} max={to || today} onChange={e => setFrom(e.target.value)} /></label>
      <label>To (UTC)<input required type="date" value={to} min={from} max={today} onChange={e => setTo(e.target.value)} /></label>
      <button type="submit">Apply</button>
    </form>}</>,
  };
}

function TransactionsCard() {
  const [range, setRange] = useState<(typeof transactionRanges)[number]>("24H");
  const {value, message, delay} = useAnalytics("transactions?range=" + range, "transactions", data => {
    if (data.status !== "ready" || !Array.isArray(data.buckets) || data.buckets.length > 24) throw new Error("Invalid history");
    if (data.liquidityPending === true) return null;
    const buckets = data.buckets.map(value => {
      const { start, count } = object(value);
      if (typeof start !== "number" || typeof count !== "number" || !Number.isSafeInteger(start) || !Number.isSafeInteger(count) || count < 0) throw new Error("Invalid bucket");
      return {start,count};
    });
    return buckets;
  });
  const points = value ?? [];
  const peak = Math.max(0, ...points.map(point => point.count));
  return <article className={styles.panel + " " + styles.transactionsPanel}>
    <header className={styles.volumeHeader}>
      <h2 className={styles.transactionTitle}><svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"><path d="M2 6h15l-3-3m3 3-3 3M18 14H3l3-3m-3 3 3 3" /></svg>Transactions</h2>
      <div className={styles.periods} role="group" aria-label="Transaction time range">
        {transactionRanges.map(value => <button key={value} type="button" aria-pressed={range === value} onClick={() => setRange(value)}>{value}</button>)}
      </div>
    </header>
    <small className={styles.activityNote}>{delay || "Swaps, deposits and withdrawals"}</small>
    {peak > 0 ? <figure className={styles.txFigure}>
      <div className={styles.txBars} aria-label="Confirmed swap and liquidity transactions">
        {points.map(point => {
          const label = new Date(point.start * 1000).toLocaleString() + " · " + point.count + " transactions";
          return <div key={point.start} title={label} role="img" aria-label={label} style={{height: (100 * point.count / peak) + "%"}} />;
        })}
      </div>
      <figcaption>{new Date(points[0]!.start * 1000).toLocaleString()} · {points.reduce((sum,point) => sum + point.count, 0).toLocaleString()} transactions</figcaption>
    </figure> : <div className={styles.emptyChart} role="status">{value === null ? "Indexing deposits and withdrawals" : value ? "No confirmed transactions in this period" : message}</div>}
  </article>;
}

const feePeriods = ["24h", "7d", "30d"] as const;

function TokenTotals({kind, period}: {kind: "deposits" | "withdrawals" | "fees"; period?: (typeof feePeriods)[number]}) {
  const fees = kind === "fees";
  const path = fees ? "fees?kind=pool&range=" + period : kind;
  const {value, message, delay} = useAnalytics(path, kind, data => {
    if (!Array.isArray(data.totals)) throw new Error("Invalid token totals");
    return data.totals.map(item => {
      const {symbol, amount} = object(item);
      if (typeof symbol !== "string" || typeof amount !== "string" || !/^\d+(?:\.\d+)?$/.test(amount)) {
        throw new Error("Invalid token amount");
      }
      const display = Number(amount).toLocaleString("en-US", {maximumSignificantDigits: 6});
      return <span key={symbol} title={amount + " " + symbol}>{display} {symbol}</span>;
    });
  });
  return <>
    <strong className={styles.tokenTotals}>{value ? value.length ? value : "0" : "—"}</strong>
    <small>{!value ? message : delay || (fees ? "Est. Cadinal pool fees · 0.3% per hop" : "Cadinal pools · listed tokens")}</small>
  </>;
}

type ChartMode = "bars" | "line" | "area";
type ChartPoint = { x: number; y: number };

function CurvedSeries({ points, mode }: { points: ChartPoint[]; mode: "line" | "area" }) {
  const gradientId = useId();
  const first = points[0];
  if (!first) return null;
  if (points.length === 1) {
    return <circle cx={first.x} cy={Math.min(98, Math.max(2, first.y))} r="2" fill="currentColor" />;
  }

  // Equally spaced buckets: flatten peaks and use the harmonic mean elsewhere
  // so the curve passes through each value without overshooting its neighbors.
  const tangents = points.map(({ y }, i) => {
    if (i === 0) return points[1].y - y;
    if (i === points.length - 1) return y - points[i - 1].y;
    const before = y - points[i - 1].y;
    const after = points[i + 1].y - y;
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });
  let path = `M ${first.x} ${first.y}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const next = points[i];
    const dx = (next.x - prev.x) / 3;
    path += ` C ${prev.x + dx} ${prev.y + tangents[i - 1] / 3} ${next.x - dx} ${next.y - tangents[i] / 3} ${next.x} ${next.y}`;
  }

  return <>
    {mode === "area" && <>
      <defs>
        <linearGradient id={gradientId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.5" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path d={`${path} V 100 H ${first.x} Z`} fill={`url(#${gradientId})`} />
    </>}
    <path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
      strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
  </>;
}

function ChartIcon({ kind }: { kind: ChartMode | "calendar" }) {
  const drawing = {
    bars: <path d="M3 3v14h14M7 13V8m4 5V4m4 9v-3" />,
    area: <path d="M3 3v14h14M5.5 13c1.5-4 3-6 5-4s3.5 3 6-4" />,
    line: <path d="m2.5 14 5.5-5.5 3.5 3.5 6-7M13 5h4.5v4.5" />,
    calendar: <><rect x="3" y="4" width="14" height="13" rx="2" /><path d="M6.5 2.5v3M13.5 2.5v3M3 8h14M6.5 11h1m2 0h1m2 0h1m-7 3h1m2 0h1" /></>,
  };
  return <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{drawing[kind]}</svg>;
}

function ChartTypeButtons({ mode, onChange }: { mode?: ChartMode; onChange?: (mode: ChartMode) => void }) {
  return <div className={styles.chartTypes} role="group" aria-label="Chart type">
    {(["bars", "area", "line"] as const).map(kind => {
      const label = { bars: "Bar chart", area: "Area chart", line: "Line chart" }[kind];
      return <button key={kind} type="button" aria-label={label} aria-pressed={mode === kind}
        title={onChange ? label : "Historical activity is unavailable"} disabled={!onChange} onClick={() => onChange?.(kind)}>
        <ChartIcon kind={kind} />
      </button>;
    })}
  </div>;
}

const volumeRanges = ["1D", "7D", "1M", "3M", "1Y"] as const;

const volumeWindows = {"1D":"24H","7D":"7D","1M":"30D","3M":"90D","1Y":"1Y"} as const;

function formatVolume(raw: bigint) {
  const fraction = (raw % BigInt(1000000)).toString().padStart(6, "0").replace(/0+$/, "");
  return (raw / BigInt(1000000)).toLocaleString("en-US") + (fraction ? "." + fraction : "");
}

function VolumeCard() {
  const [mode, setMode] = useState<ChartMode>("bars");
  const [range, setRange] = useState<(typeof volumeRanges)[number]>("1M");

  const picker = useDatePicker(volumeWindows[range]);
  const {query,custom} = picker;
  const period = picker.label ?? range;
  const {value, message, delay} = useAnalytics("transactions?" + query, "volume history", data => {
    if (data.status !== "ready" || !Array.isArray(data.buckets) || data.buckets.length > 24) throw new Error("Invalid volume history");
    const points = data.buckets.map(value => {
      const {start, usdVolumeRaw, priced, swaps} = object(value);
      if (typeof start !== "number" || !Number.isSafeInteger(start) || typeof usdVolumeRaw !== "string" ||
          !/^\d{1,100}$/.test(usdVolumeRaw)) throw new Error("Invalid volume bucket");
      if (typeof priced !== "number" || typeof swaps !== "number" || !Number.isSafeInteger(priced) ||
          !Number.isSafeInteger(swaps) || priced < 0 || priced > swaps) throw new Error("Invalid price coverage");
      return {start, raw:BigInt(usdVolumeRaw), priced, swaps};
    });
    return points;
  });
  const points = value ?? [];
  const priced = points.reduce((n,p) => n+p.priced,0);
  const swaps = points.reduce((n,p) => n+p.swaps,0);
  const total = points.reduce((sum, p) => sum + p.raw, BigInt(0));
  const peak = points.reduce((max, p) => p.raw > max ? p.raw : max, BigInt(0));
  const inset = mode === "bars" ? 0 : 1;
  const step = 240 / Math.max(1, points.length);
  const bars = points.map((p,i) => ({
    unpriced: p.swaps > 0 && !p.priced,
    x:(i + 0.5) * step,
    y:100 - inset - (100 - 2 * inset) * Number(p.raw) / Number(peak || BigInt(1)),
    label:new Date(p.start * 1000).toLocaleString() + (p.swaps && !p.priced ? " · Unpriced" : " · $" + formatVolume(p.raw)) + " · " + p.priced + "/" + p.swaps + " priced",
  }));
  // No trading in a bucket is a real zero. Missing prices are a gap.
  const segments: ChartPoint[][] = [[]];
  for (const bar of bars) {
    if (bar.unpriced) segments.push([]);
    else segments[segments.length - 1].push(bar);
  }
  return <article className={styles.panel + " " + styles.featurePanel + " " + styles.volumePanel}>
    <header className={styles.volumeHeader}>
      <h2>Total Volume</h2>
      <div className={styles.chartControls}>
        <ChartTypeButtons mode={mode} onChange={setMode} />
        <div className={styles.periods} role="group" aria-label="Volume time range">
          {volumeRanges.map(value => <button key={value} type="button" aria-pressed={!custom && range === value} onClick={() => {picker.clear(); setRange(value);}}>{value}</button>)}
          {picker.button}
        </div>
      </div>
    </header>
    {picker.form}
    <div className={styles.featureValue}><strong>{points.length && (priced || !swaps) ? "$"+formatVolume(total) : "—"}</strong></div>
    <div className={styles.volumeChanges}><span>Estimated USD · {period}{points.length > 0 && ` · ${priced} of ${swaps} swaps priced`}</span></div>
    {delay && <small className={styles.activityNote}>{delay}</small>}
    <div className={styles.volumePlot}>
      <span aria-hidden="true" className={styles.volumeWatermark}>Cadinal</span>
      {peak > BigInt(0) ? <svg className={styles.volumeSeries} viewBox="0 0 240 100" preserveAspectRatio="none" role="img" aria-label={period + " estimated USD swap volume"}>
        {mode !== "bars" && segments.map(segment => segment.length > 0 &&
          <CurvedSeries key={segment[0].x} points={segment} mode={mode} />)}
        {bars.map((b,i) => <g key={points[i]!.start}>
          {mode === "bars" && <rect x={b.x-step*.4} y={b.y} width={step*.8} height={100-b.y} fill="currentColor" />}
          <rect x={b.x-step/2} width={step} height="100" fill="transparent"><title>{b.label}</title></rect>
        </g>)}
      </svg> : <span className={styles.volumeEmpty} role="status">{value ? "No priced volume in this period" : message}</span>}
    </div>
  </article>;
}

export function AnalyticsDashboard() {
  const [feePeriod, setFeePeriod] = useState<(typeof feePeriods)[number]>("24h");
  const tradeData = useAnalytics("trades", "confirmed trades", data => {
    if (data.status !== "ready" || typeof data.swaps !== "string" || typeof data.traders !== "string" ||
        !/^\d{1,30}$/.test(data.swaps) || !/^\d{1,30}$/.test(data.traders)) throw new Error("Invalid trade counts");
    const displayVolume = (value: unknown) => {
      if (typeof value !== "string" || !/^\d+(?:\.\d{1,6})?$/.test(value)) return "—";
      const [whole, fraction] = value.split(".");
      return BigInt(whole!).toLocaleString("en-US") + (fraction ? "." + fraction : "");
    };
    if (![data.priced,data.priced24h,data.swaps24h].every(v => typeof v === "string" && /^\d+$/.test(v)) ||
        [data.usdVolume,data.usdVolume24h].some(v => displayVolume(v) === "—")) throw new Error("Invalid USD metrics");
    return {volume: data.priced === "0" && data.swaps !== "0" ? "—" : "$"+displayVolume(data.usdVolume),
      daily: data.priced24h === "0" && data.swaps24h !== "0" ? "—" : "$"+displayVolume(data.usdVolume24h),
      coverage:`${data.priced} of ${data.swaps} swaps priced`, dailyCoverage:`${data.priced24h} of ${data.swaps24h} swaps priced`, swaps: BigInt(data.swaps).toLocaleString("en-US"), traders: BigInt(data.traders).toLocaleString("en-US")};
  });
  const trades = tradeData.value;
  const tradeStatus = trades ? "Confirmed swaps" : tradeData.message;
  const users = useAnalytics("users", "swap and LP history", data => {
    const blocks = Object.values(object(data.indexedThrough));
    if (data.chainId !== 19480 || data.metric !== "unique_successful_swap_or_lp_wallets" ||
        typeof data.totalUsers !== "string" || !/^(0|[1-9][0-9]{0,30})$/.test(data.totalUsers) ||
        !blocks.length || !blocks.every((block): block is string => typeof block === "string" && /^[0-9]+$/.test(block))) {
      throw new Error("Invalid user snapshot");
    }
    return { total: BigInt(data.totalUsers).toLocaleString("en-US"),
      block: blocks.reduce((a, b) => BigInt(a) < BigInt(b) ? a : b) };
  });

  return <div className={styles.dashboard}>

    <Section title="Live market snapshot" />
    {tradeData.delay && <div role="status" className={styles.activityNote}>Swap totals · {tradeData.delay}</div>}
    <section className={styles.overview}>
      <VolumeCard />
      <div className={styles.sideOverview}>
        <div className={styles.miniMetrics}>
          <article className={styles.miniMetric}>
            <span className={styles.metricLabel}>
              <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="m2 6 8-4 8 4-8 4z" fill="currentColor" />
                <path d="m2 10 8 4 8-4M2 14l8 4 8-4" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
              </svg>
              24h trading volume
            </span>
            <strong>{trades?.daily ?? "—"}</strong>
            <small>Estimated USD · {trades?.dailyCoverage ?? tradeStatus}</small>
          </article>
          <article className={styles.miniMetric}>
            <span className={styles.metricLabel}>
              <svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <circle cx="7" cy="6" r="3" /><circle cx="14" cy="7" r="2.3" />
                <path d="M1 16a6 6 0 0 1 12 0v1H1zm13.5 0a7.5 7.5 0 0 0-1.6-4.7A4.6 4.6 0 0 1 19 15.7v.8h-4.5z" />
              </svg>
              Total Traders
            </span>
            <strong>{trades?.traders ?? "—"}</strong>
            <small>{tradeStatus}</small>
          </article>
          <article className={styles.miniMetric}>
            <span className={styles.metricLabel}>
              <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M2.5 6.5h15m-3-3 3 3-3 3M17.5 13.5h-15m3-3-3 3 3 3" />
              </svg>
              Total Swaps
            </span>
            <strong>{trades?.swaps ?? "—"}</strong>
            <small>{tradeStatus}</small>
          </article>
          <article className={styles.miniMetric}>
            <div className={styles.feeHeader}>
              <span className={styles.metricLabel}>
                <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                  <ellipse cx="10" cy="5" rx="6.5" ry="2.5" />
                  <path d="M3.5 5v10c0 3.3 13 3.3 13 0V5M3.5 8.3c0 3.3 13 3.3 13 0M3.5 11.7c0 3.3 13 3.3 13 0" />
                </svg>
                Fees
              </span>
              <div className={styles.feePeriods} role="group" aria-label="Fee time range">
                {feePeriods.map(period => (
                  <button key={period} type="button" aria-pressed={feePeriod === period} onClick={() => setFeePeriod(period)}>
                    {period}
                  </button>
                ))}
              </div>
            </div>
            <TokenTotals kind="fees" period={feePeriod} />
          </article>
        </div>
        <TransactionsCard />
      </div>
    </section>

    <Section title="All-Time" />
    <section className={styles.allTime} aria-labelledby="all-time-statistics">
      <div className={styles.allTimeMetric}>
        <h2 id="all-time-statistics" className={styles.allTimeTitle}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d="M1 10h3v5H1zm5-4h3v9H6zm5-4h3v13h-3z" />
          </svg>
          All-Time Statistics
        </h2>
      </div>
      <AllTimeMetric label="Total Users" value={users.value?.total}
        detail={users.value ? users.delay || "Unique wallets through block " + users.value.block : users.message} />
      <AllTimeMetric label="Total Volume" value={trades?.volume ?? "—"} detail={tradeData.delay || `Estimated USD · ${trades?.coverage ?? tradeStatus}`} />
      <article className={styles.allTimeMetric}><span>Total Deposits (All Time)</span><TokenTotals kind="deposits" /></article>
      <article className={styles.allTimeMetric}><span>Total Withdrawals (All Time)</span><TokenTotals kind="withdrawals" /></article>
      <div className={styles.allTimeMetric} aria-hidden="true" />
    </section>
    <Section title="User Growth" />
    <section className={styles.growthGrid} aria-label="User growth analytics">
      <ActivitySeriesCard series="assetTraders" />
      <ActivitySeriesCard series="growth" />
    </section>

    <Section title="Trading Activity" />
    <section className={styles.growthGrid + " " + styles.tradingActivity} aria-label="Trading activity analytics">
      <ActivitySeriesCard series="trades" />
      <ActivitySeriesCard series="active" />
    </section>

    <Section title="Liquidity & Top Users" />
    <section className={styles.growthGrid} aria-label="Liquidity and top user analytics">
      <SlippageCard />
      <TopUsersCard />
    </section>

    <footer className={styles.footer}>Confirmed QMS testnet activity. User counts include swaps and liquidity actions. USD totals include priced swaps only.</footer>
  </div>;
}

function Section({ title }: { title: string }) { return <div className={styles.section}><span>{title}</span><i /></div>; }
function AllTimeMetric({ label, value = "—", detail }: { label: string; value?: string; detail: string }) {
  return <article className={styles.allTimeMetric}><span>{label}</span><strong>{value}</strong><small>{detail}</small></article>;
}

function ActivitySeriesCard({series}: {series: "growth" | "trades" | "active" | "assetTraders"}) {
  const growth = series === "growth";
  const trades = series === "trades";
  const titles = {growth:"Cumulative New Users", trades:"Number of Trades", active:"Daily Active Users", assetTraders:"Unique Traders by Asset"};
  const [cumulative, setCumulative] = useState(growth);
  const [asset, setAsset] = useState("");
  const [range, setRange] = useState("M");
  const [mode, setMode] = useState<ChartMode>(growth ? "line" : "bars");
  const path = (trades ? "trade-counts" : "daily-users") + "?range=" + range
    + (growth ? "&series=growth" : series === "assetTraders" ? "&series=traders" : "")
    + (asset ? "&asset=" + asset : "");
  const {value, message, delay} = useAnalytics(path, "activity history", data => {
    if (data.status !== "ready" || !Array.isArray(data.buckets) || data.buckets.length > 365) throw new Error("Invalid wallet history");
    const points = data.buckets.map(value => {
      const {start,count,cumulative:total} = object(value);
      if (typeof start !== "number" || !Number.isSafeInteger(start) || typeof count !== "number" || !Number.isSafeInteger(count) || count < 0) throw new Error("Invalid wallet count");
      if ((growth || trades) && (typeof total !== "number" || !Number.isSafeInteger(total) || total < count)) throw new Error("Invalid cumulative count");
      return {start,count,total:growth || trades ? Number(total) : count};
    });
    return points;
  });
  const points = (value ?? []).map(p => ({...p, count:(growth || trades) && cumulative ? p.total : p.count}));
  const empty = trades ? "No trades in this period" : growth ? "No new users in this period" : "No active wallets in this period";
  const peak = Math.max(0,...points.map(p => p.count));
  const step = 365 / Math.max(1, points.length);
  const chart = points.map((p,i) => ({x:(i+.5)*step, y:99-98*p.count/(peak || 1),
    label:new Date(p.start*1000).toISOString().slice(0,10) + " UTC · " + p.count + (trades ? " trades" : " wallets")}));
  return <article className={styles.activityCard}>
    <div className={styles.growthHeading}><h2>{titles[series]}</h2></div>
    {(trades || series === "assetTraders") && <label>Input asset <select value={asset} onChange={event => setAsset(event.target.value)}>
      <option value="">All assets</option>{["WQMS","USDC","WETH","WBTC","USDT"].map(symbol => <option key={symbol}>{symbol}</option>)}
    </select></label>}
    {growth || trades ? <div className={styles.periods} role="group" aria-label={trades ? "Trade series" : "First-time swap or liquidity wallets"}>
      <button type="button" aria-pressed={!cumulative} onClick={() => setCumulative(false)}>{trades ? "Daily trades" : "Daily new wallets"}</button>
      <button type="button" aria-pressed={cumulative} onClick={() => setCumulative(true)}>{trades ? "Cumulative trades" : "Cumulative wallets"}</button>
    </div> : <div className={styles.dailyLegend}><span><i />{series === "assetTraders" ? "Unique swap wallets per UTC day" : "Swap and LP wallets per UTC day"}</span></div>}
    <div className={styles.activityToolbar}>
      <ChartTypeButtons mode={mode} onChange={setMode} />
      <div className={styles.periods} role="group" aria-label={trades ? "Trade time range" : "Active wallet time range"}>
        {["D","W","M","Y"].map(value => <button key={value} aria-pressed={value === range} onClick={() => setRange(value)}>{value}</button>)}
      </div>
    </div>
    {delay && <small className={styles.activityNote}>{delay}</small>}
    <div className={styles.growthChart}>
      {peak ? <svg className={styles.volumeSeries} viewBox="0 0 365 100" preserveAspectRatio="none" role="img" aria-label={trades ? "Confirmed trades by UTC day" : growth ? "Wallets by first confirmed swap or LP action, UTC" : series === "active" ? "Unique swap and LP wallets by day" : "Unique swap wallets by day"}>
        {mode !== "bars" && <CurvedSeries points={chart} mode={mode} />}
        {chart.map(p => <g key={p.x}>
          {mode === "bars" && <rect x={p.x-step*.4} y={p.y} width={step*.8} height={100-p.y} opacity={p.y === 99 ? 0 : 1} fill="currentColor" />}
          <rect x={p.x-step/2} width={step} height="100" fill="transparent"><title>{p.label}</title></rect>
        </g>)}
      </svg> : <div className={styles.growthUnavailable} role="status">{value ? empty : message}</div>}
    </div>
  </article>;
}
function SlippageCard() {
  const [range,setRange] = useState("M");
  const {value, message, delay} = useAnalytics("slippage?range=" + range, "slippage history", data => {
    if (data.status !== "ready" || !Array.isArray(data.points) || data.points.length > 365) throw new Error("Invalid slippage history");
    const points = data.points.map(value => {
      const {day,percent,samples} = object(value);
      if (typeof day !== "number" || !Number.isSafeInteger(day) || typeof percent !== "number" || !Number.isFinite(percent) ||
          typeof samples !== "number" || !Number.isSafeInteger(samples) || samples < 1) throw new Error("Invalid slippage measurement");
      return {day,percent,samples};
    });
    if (typeof data.firstDay !== "number" || !Number.isSafeInteger(data.firstDay)) throw new Error("Invalid daily range");
    return {points,firstDay:data.firstDay};
  });
  const points = value?.points ?? [];
  const peak = Math.max(...points.map(p => Math.abs(p.percent)),0) || 1;
  const days = {D:1,W:7,M:30,Y:365}[range] ?? 30;
  const first = value?.firstDay ?? 0;
  return <article className={styles.activityCard}>
    <div className={styles.growthHeading}><h2>Slippage</h2></div>
    <div className={styles.activityToolbar}><span>{delay || "Daily average · positive means less received"}</span>
      <div className={styles.periods} role="group" aria-label="Slippage time range">
        {["D","W","M","Y"].map(value => <button key={value} aria-pressed={value === range} onClick={() => setRange(value)}>{value}</button>)}
      </div>
    </div>
    <div className={styles.growthChart}>{points.length ? <svg className={styles.volumeSeries} viewBox="0 0 365 100" preserveAspectRatio="none" role="img" aria-label="Daily average execution slippage">
      <line x2="365" y1="50" y2="50" stroke="currentColor" opacity=".4" />
      {points.map(p => {
        const y = 50-46*p.percent/peak;
        return <rect key={p.day} x={(p.day-first+.1)*365/days} width={.8*365/days} y={Math.min(50,y)} height={Math.max(1,Math.abs(50-y))} fill="currentColor">
          <title>{new Date(p.day*86400000).toISOString().slice(0,10)} UTC · {p.percent.toFixed(3)}% · {p.samples} matched</title>
        </rect>;
      })}
    </svg> : <div className={styles.growthUnavailable} role="status">{value ? "No confirmed swaps matched a prepared quote in this period" : message}</div>}</div>
  </article>;
}
function TopUsersCard() {
  const [page, setPage] = useState(1);
  const {value: current, message, delay} = useAnalytics("top-users?page=" + page, "wallet rankings", data => {
    if (data.status !== "ready" || typeof data.hasNext !== "boolean" || !Array.isArray(data.users) || data.users.length > 10) throw new Error("Invalid leaderboard");
    const users = data.users.map(value => {
      const {wallet, usdVolumeRaw} = object(value);
      if (typeof wallet !== "string" || !/^0x[0-9a-f]{40}$/i.test(wallet) || typeof usdVolumeRaw !== "string" ||
          !/^\d{1,100}$/.test(usdVolumeRaw)) throw new Error("Invalid ranked wallet");
      return {wallet, volume:"$"+formatVolume(BigInt(usdVolumeRaw))};
    });
    return {users,hasNext:data.hasNext};
  });
  return <article className={styles.activityCard + " " + styles.topUsersCard}>
    <div className={styles.growthHeading}><h2>Top Users By Volume</h2></div>
    <div className={styles.usersTable}>
      <table className={styles.rankedWallets}>
        <thead><tr><th scope="col">Wallet</th><th scope="col">Estimated USD volume</th></tr></thead>
        <tbody>{current?.users.map((user,index) => <tr key={user.wallet}>
          <td title={user.wallet}>{(page-1)*10+index+1}. {user.wallet.slice(0,6)}…{user.wallet.slice(-4)}</td>
          <td>{user.volume}</td>
        </tr>)}</tbody>
      </table>
      {!current?.users.length && <div className={styles.usersEmpty} role="status">{current ? "No ranked wallets on this page" : message}</div>}
      <div className={styles.usersTableFoot}><span>{delay || "All-time priced swaps"}</span><div>
        <button disabled={page === 1} aria-label="Previous page" onClick={() => setPage(page-1)}>‹</button>
        <span>Page {page}</span>
        <button disabled={!current?.hasNext} aria-label="Next page" onClick={() => setPage(page+1)}>›</button>
      </div></div>
    </div>
  </article>;
}
