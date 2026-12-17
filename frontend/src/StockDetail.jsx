// src/StockDetail.jsx
//
// Stock detail panel for the Market Radar: opened by clicking a radar dot,
// a signal row, or a search result. The app has no separate stock page, so
// this slide-over is the stock-detail interface: price, move, why it was
// flagged, the numbers behind the signal, the cached 7-day sparkline, and a
// one-click add to the watchlist (existing POST /watchlist).

import { useEffect, useRef } from 'react';
import { Sparkline } from './Sparkline';
import { formatPct, formatPrice, formatRatio, formatVolume } from './format';

const KIND_LABEL = {
  up: 'Strong upward movement',
  down: 'Strong downward movement',
  volume: 'Unusual volume',
  volatility: 'High volatility',
  watch: 'Approaching a key level',
  normal: 'Normal activity',
};

export function StockDetail({ symbol, stock, rangeLabel, busy, onAdd, onClose }) {
  const closeRef = useRef(null);

  useEffect(() => {
    closeRef.current?.focus();
    function onKey(e) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const tone = stock?.kind === 'watch' ? (stock.dominant === 'volume' ? 'volume' : 'watch') : stock?.kind || 'normal';
  const up = (stock?.changePct ?? 0) >= 0;

  return (
    <div className="sd" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="sd__panel" role="dialog" aria-modal="true" aria-label={`${symbol} details`}>
        <header className="sd__head">
          <div>
            <h2>{symbol}</h2>
            <p>{[stock?.name !== symbol ? stock?.name : null, stock?.sector, 'NSE'].filter(Boolean).join(' · ')}</p>
          </div>
          <button ref={closeRef} type="button" className="sd__close" onClick={onClose} aria-label="Close details">×</button>
        </header>

        {!stock && <p className="sd__muted">This stock isn&apos;t on the radar. Add it to your watchlist to start tracking it.</p>}
        {stock && !stock.available && (
          <p className="sd__muted">Price history for {symbol} is still loading. It will appear on the radar shortly.</p>
        )}

        {stock?.available && (
          <>
            <div className="sd__price">
              <strong>{formatPrice(stock.price)}</strong>
              <span className={up ? 'is-up' : 'is-down'}>{formatPct(stock.changePct, 2)}</span>
              <small>{rangeLabel === 'Live' ? 'vs previous close' : `over ${rangeLabel}`}</small>
            </div>

            <div className={`sd__signal sig-soft--${tone}`}>
              <span className="sd__signal-kind">{KIND_LABEL[stock.kind]}</span>
              {stock.badge && <span className={`sig-badge sig-tone--${tone}`}>{stock.badge}</span>}
              <p>{stock.reason}</p>
            </div>

            <dl className="sd__stats">
              <div><dt>Move vs normal</dt><dd>{stock.z !== null ? `${Math.abs(stock.z).toFixed(1)}×` : '—'}</dd></div>
              <div><dt>Volume vs avg</dt><dd>{formatRatio(stock.volumeRatio)}</dd></div>
              <div><dt>Swings vs normal</dt><dd>{formatRatio(stock.volatilityRatio)}</dd></div>
              <div><dt>Reference price</dt><dd>{formatPrice(stock.previous)}</dd></div>
              <div><dt>Volume</dt><dd>{formatVolume(stock.currentVolume)}</dd></div>
              <div><dt>Avg volume</dt><dd>{formatVolume(stock.avgVolume)}</dd></div>
            </dl>

            <div className="sd__spark">
              <span>Last 7 sessions</span>
              <Sparkline closes={stock.sparklineCloses} width={300} height={64} color={up ? 'var(--sig-up)' : 'var(--sig-down)'} />
            </div>

            {stock.isStale && <p className="sd__muted">The latest quote is delayed.</p>}
          </>
        )}

        <footer className="sd__foot">
          {stock?.inWatchlist ? (
            <span className="sd__in">✓ In your watchlist</span>
          ) : (
            <button type="button" className="mr-btn mr-btn--primary" disabled={busy} onClick={() => onAdd(symbol)}>
              {busy ? 'Adding…' : '+ Add to watchlist'}
            </button>
          )}
        </footer>
      </aside>
    </div>
  );
}
