// src/MarketRadar.jsx
//
// Market Radar dashboard: "don't watch every stock — let the system tell you
// which ones deserve attention."
//
// One request feeds the whole page: GET /radar/map?range=… returns every
// scorable stock (curated Nifty 50 universe + the user's own watchlist) with
// its signal already classified server-side (radar/signal.js). Category
// filtering is client-side, so switching category costs no request; changing
// the time range refetches. Polling rides the app-wide interval and pauses
// while the tab is hidden, like the watchlist and ticker strip.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api';
import { RadarChart } from './RadarChart';
import { StockDetail } from './StockDetail';
import { formatDateTime, formatPct, formatPrice } from './format';

const RADAR_POLL_MS = Number(import.meta.env.VITE_POLL_INTERVAL_MS) || 20000;

const RANGES = [
  { id: 'live', label: 'Live' },
  { id: '1d', label: '1D' },
  { id: '1w', label: '1W' },
  { id: '1m', label: '1M' },
];

const CATEGORIES = [
  { id: 'all', label: 'All Stocks', match: () => true },
  { id: 'mine', label: 'My Watchlist', match: (s) => s.inWatchlist },
  { id: 'nifty', label: 'Nifty 50', match: (s) => s.inUniverse },
  { id: 'Banking', label: 'Banking', match: (s) => s.sector === 'Banking' },
  { id: 'IT', label: 'IT', match: (s) => s.sector === 'IT' },
  { id: 'Auto', label: 'Auto', match: (s) => s.sector === 'Auto' },
  { id: 'FMCG', label: 'FMCG', match: (s) => s.sector === 'FMCG' },
  { id: 'Energy', label: 'Energy', match: (s) => s.sector === 'Energy' },
  { id: 'Pharma', label: 'Pharma', match: (s) => s.sector === 'Pharma' },
  { id: 'indices', label: 'Indices', match: () => false },
];

const SIGNAL_KINDS = new Set(['up', 'down', 'volume', 'volatility']);

function Icon({ name, size = 18 }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
  switch (name) {
    case 'up': return <svg {...common}><path d="M12 19V5" /><path d="M5 12l7-7 7 7" /></svg>;
    case 'down': return <svg {...common}><path d="M12 5v14" /><path d="M19 12l-7 7-7-7" /></svg>;
    case 'volume': return <svg {...common}><path d="M6 20v-6" /><path d="M12 20V8" /><path d="M18 20V4" /></svg>;
    case 'volatility': return <svg {...common}><path d="M3 12h3l3-7 4 14 3-7h5" /></svg>;
    case 'watch': return <svg {...common}><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4" /><circle cx="12" cy="12" r="0.8" fill="currentColor" /></svg>;
    case 'trend-up': return <svg {...common}><path d="M3 17l6-6 4 4 8-8" /><path d="M15 7h6v6" /></svg>;
    case 'trend-down': return <svg {...common}><path d="M3 7l6 6 4-4 8 8" /><path d="M15 17h6v-6" /></svg>;
    case 'clock': return <svg {...common}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>;
    case 'bulb': return <svg {...common}><path d="M9 18h6" /><path d="M10 21h4" /><path d="M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z" /></svg>;
    case 'arrow': return <svg {...common}><path d="M5 12h14" /><path d="M13 6l6 6-6 6" /></svg>;
    default: return null;
  }
}

function iconFor(s) {
  if (s.kind === 'watch') return s.dominant === 'volume' ? 'volume' : 'watch';
  return s.kind;
}

function SignalRow({ s, onSelect }) {
  const tone = s.kind === 'watch' ? (s.dominant === 'volume' ? 'volume' : 'watch') : s.kind;
  return (
    <li>
      <button type="button" className={`sig-row sig-row--${tone}`} onClick={() => onSelect(s.symbol)}>
        <span className={`sig-row__icon sig-tone--${tone}`}><Icon name={iconFor(s)} size={16} /></span>
        <span className="sig-row__main">
          <span className="sig-row__sym">
            {s.symbol}
            {s.inWatchlist && <span className="sig-row__mine" title="In your watchlist" />}
          </span>
          <span className="sig-row__why">{s.headline}</span>
        </span>
        <span className={`sig-row__chg ${s.changePct >= 0 ? 'is-up' : 'is-down'}`}>{formatPct(s.changePct)}</span>
        {s.badge && <span className={`sig-badge sig-tone--${tone}`}>{s.badge}</span>}
      </button>
    </li>
  );
}

function SignalCard({ title, subtitle, items, empty, onSelect, limit }) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? items : items.slice(0, limit);
  return (
    <section className="mr-card sig-card">
      <header className="sig-card__head">
        <div>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
        {items.length > limit && (
          <button type="button" className="mr-link" onClick={() => setExpanded((v) => !v)}>
            {expanded ? 'Show less' : `View all (${items.length})`} <Icon name="arrow" size={14} />
          </button>
        )}
      </header>
      {items.length === 0 ? (
        <p className="sig-card__empty">{empty}</p>
      ) : (
        <ul className="sig-list">
          {shown.map((s) => <SignalRow key={s.symbol} s={s} onSelect={onSelect} />)}
        </ul>
      )}
    </section>
  );
}

export function MarketRadar({ onAdd, selectSymbol, onSelectHandled, onStocks }) {
  const [range, setRange] = useState('live');
  const [category, setCategory] = useState('all');
  const [data, setData] = useState(null); // null = loading
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef(null);
  const rangeRef = useRef(range);
  rangeRef.current = range;

  const refresh = useCallback(async () => {
    const requested = rangeRef.current;
    try {
      const res = await api.getRadarMap(requested);
      if (requested !== rangeRef.current) return; // a newer range was picked meanwhile
      setData(res);
      setError(false);
      onStocks?.(res.stocks);
    } catch (_) {
      // Keep last-known data on transient failures; a 401 is handled by the
      // app-level auth flip.
      setError(true);
    }
  }, [onStocks]);

  useEffect(() => {
    setData((d) => (d && d.range === range ? d : null));
    refresh();
    function schedule() { timer.current = setInterval(refresh, RADAR_POLL_MS); }
    function clear() { if (timer.current) clearInterval(timer.current); }
    function handleVisibility() {
      if (document.hidden) clear();
      else { refresh(); schedule(); }
    }
    schedule();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      clear();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [range, refresh]);

  // A symbol chosen from the global search opens its detail here.
  useEffect(() => {
    if (selectSymbol) {
      setSelected(selectSymbol);
      if (selectSymbol && data && !data.stocks.some((s) => s.symbol === selectSymbol)) setCategory('all');
      onSelectHandled?.();
    }
  }, [selectSymbol, data, onSelectHandled]);

  const cat = CATEGORIES.find((c) => c.id === category) || CATEGORIES[0];
  const allStocks = useMemo(() => (data ? data.stocks : []), [data]);
  const ready = useMemo(() => allStocks.filter((s) => s.available), [allStocks]);
  const visible = useMemo(() => ready.filter(cat.match), [ready, cat]);
  const pending = allStocks.filter((s) => !s.available && cat.match(s)).length;

  const topSignals = visible
    .filter((s) => SIGNAL_KINDS.has(s.kind))
    .sort((a, b) => b.strength - a.strength);
  const watchList = visible
    .filter((s) => s.kind === 'watch')
    .sort((a, b) => b.strength - a.strength);

  const counts = useMemo(() => {
    const out = {};
    for (const c of CATEGORIES) out[c.id] = c.id === 'indices' ? (data?.indices?.length || 0) : ready.filter(c.match).length;
    return out;
  }, [ready, data]);

  const selectedStock = selected ? allStocks.find((s) => s.symbol === selected) : null;
  const isLive = range === 'live';
  const marketClosed = data?.marketClosed;

  async function handleAdd(symbol) {
    setBusy(true);
    try {
      await onAdd(symbol);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mr">
      <header className="mr-head">
        <div className="mr-head__title">
          <h1>Market Radar</h1>
          <p>Live market signals. Know where to look, and why.</p>
        </div>
        <div className="mr-head__controls">
          <div className="mr-seg" role="radiogroup" aria-label="Time range">
            {RANGES.map((r) => (
              <button
                key={r.id}
                type="button"
                role="radio"
                aria-checked={range === r.id}
                className={`mr-seg__btn${range === r.id ? ' is-active' : ''}`}
                onClick={() => setRange(r.id)}
              >
                {r.id === 'live' && <span className={`mr-seg__dot${marketClosed ? ' is-off' : ''}`} />}
                {r.label}
              </button>
            ))}
          </div>
          <div className="mr-updated">
            <Icon name="clock" size={22} />
            <div>
              <span className="mr-updated__label">{marketClosed ? 'Market closed · last data' : 'Last updated'}</span>
              <span className="mr-updated__time">{formatDateTime(data?.asOf)}</span>
            </div>
          </div>
        </div>
      </header>

      {error && data && <div className="mr-banner">Couldn&apos;t refresh the radar — showing the last data. Retrying…</div>}

      <div className="mr-grid">
        <nav className="mr-card mr-cats" aria-label="Market categories">
          <ul>
            {CATEGORIES.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  className={`mr-cats__btn${category === c.id ? ' is-active' : ''}`}
                  aria-pressed={category === c.id}
                  onClick={() => setCategory(c.id)}
                >
                  <span>{c.label}</span>
                  {data && <span className="mr-cats__count">{counts[c.id]}</span>}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <section className="mr-card mr-stage" aria-label="Radar">
          {data === null && !error && (
            <div className="mr-state">
              <div className="mr-state__spinner" />
              <p>Scanning the market…</p>
            </div>
          )}
          {data === null && error && (
            <div className="mr-state">
              <p>We couldn&apos;t load the radar.</p>
              <button type="button" className="mr-btn" onClick={refresh}>Try again</button>
            </div>
          )}

          {data && category === 'indices' && (
            <div className="mr-indices">
              <h3>Index levels</h3>
              <ul>
                {data.indices.map((i) => (
                  <li key={i.symbol}>
                    <span>{i.label}</span>
                    <strong>{formatPrice(i.price)}</strong>
                    <em>{i.marketClosed ? 'Closed' : i.isStale ? 'Delayed' : 'Live'}</em>
                  </li>
                ))}
              </ul>
              <p className="mr-note">
                Index-level signals aren&apos;t scored yet — only the latest level is tracked.
                Pick a sector to see which stocks are driving the market.
              </p>
            </div>
          )}

          {data && category !== 'indices' && (
            <div className="mr-radar">
              <div className="mr-axis mr-axis--top">
                <span className="mr-axis__icon sig-tone--up"><Icon name="trend-up" size={22} /></span>
                <strong>Strong Upward Movement</strong>
                <span>Price rising with high momentum</span>
              </div>
              <div className="mr-axis mr-axis--left">
                <span className="mr-axis__icon sig-tone--volume"><Icon name="volume" size={22} /></span>
                <strong>High Volume</strong>
                <span>Unusual trading activity</span>
              </div>
              <div className="mr-axis mr-axis--right">
                <span className="mr-axis__icon sig-tone--volatility"><Icon name="volatility" size={22} /></span>
                <strong>High Volatility</strong>
                <span>Large price swings</span>
              </div>
              <div className="mr-axis mr-axis--bottom">
                <span className="mr-axis__icon sig-tone--down"><Icon name="trend-down" size={22} /></span>
                <strong>Strong Downward Movement</strong>
                <span>Price falling with high momentum</span>
              </div>

              <div className="mr-radar__chart">
                {visible.length === 0 ? (
                  <div className="mr-state mr-state--inset">
                    <p>{category === 'mine' ? 'Your watchlist is empty.' : 'No data for this category yet.'}</p>
                    <p className="mr-note">
                      {category === 'mine'
                        ? 'Add stocks to your watchlist and they’ll appear on the radar.'
                        : pending > 0 ? 'Price history is still loading — check back in a minute.' : 'Try another category.'}
                    </p>
                  </div>
                ) : (
                  <RadarChart
                    stocks={visible}
                    centerTop={isLive ? 'MARKET' : RANGES.find((r) => r.id === range).label}
                    centerBottom={isLive ? (marketClosed ? 'CLOSED' : 'LIVE') : 'VIEW'}
                    liveCenter={isLive && !marketClosed}
                    highlighted={selected}
                    onSelect={setSelected}
                  />
                )}
              </div>
            </div>
          )}

          {data && category !== 'indices' && (
            <p className="mr-stage__foot">
              {visible.length} stocks on radar
              {pending > 0 && ` · ${pending} still loading history`}
              {marketClosed && isLive && ' · market closed, showing the last session'}
            </p>
          )}
        </section>

        <div className="mr-side">
          <SignalCard
            title="Top Signals"
            subtitle="Stocks that need your attention now."
            items={data ? topSignals : []}
            limit={5}
            onSelect={setSelected}
            empty={data ? 'Nothing is moving unusually here right now. That’s a signal too.' : 'Loading…'}
          />
          <SignalCard
            title="Watch for Potential Moves"
            subtitle="Stocks approaching key levels."
            items={data ? watchList : []}
            limit={4}
            onSelect={setSelected}
            empty={data ? 'No stocks are close to a threshold.' : 'Loading…'}
          />
        </div>
      </div>

      <section className="mr-card mr-legend" aria-label="How to use Market Radar">
        <div className="mr-legend__how">
          <span className="mr-legend__bulb"><Icon name="bulb" size={26} /></span>
          <div>
            <h3>How to use Market Radar?</h3>
            <p>
              Each stock is placed by what&apos;s unusual about it — direction up or down, volume to the left,
              volatility to the right. The further from the centre, the stronger the signal, measured against
              the stock&apos;s own normal behaviour.
            </p>
          </div>
        </div>
        <ul className="mr-legend__keys">
          <li><span className="mr-key sig-bg--up" /><strong>Strong up</strong><small>Unusual rise</small></li>
          <li><span className="mr-key sig-bg--down" /><strong>Strong down</strong><small>Unusual fall</small></li>
          <li><span className="mr-key sig-bg--volume" /><strong>Volume</strong><small>Heavy trading</small></li>
          <li><span className="mr-key sig-bg--volatility" /><strong>Volatile / Watch</strong><small>Swings or near a level</small></li>
          <li><span className="mr-key sig-bg--normal" /><strong>Normal</strong><small>No unusual activity</small></li>
          <li><span className="mr-key mr-key--mine" /><strong>Ringed</strong><small>In your watchlist</small></li>
        </ul>
        <div className="mr-legend__promo">
          <strong>Stay ahead.</strong>
          <span>Let the market come to you.</span>
        </div>
      </section>

      {selected && (
        <StockDetail
          symbol={selected}
          stock={selectedStock}
          rangeLabel={RANGES.find((r) => r.id === range).label}
          busy={busy}
          onAdd={handleAdd}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}
