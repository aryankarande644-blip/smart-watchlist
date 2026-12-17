// src/RadarChart.jsx
//
// The circular Market Radar. Pure presentation: it receives already-scored
// stocks from /radar/map (kind, tier, strengths, z, …) and only decides
// WHERE to draw them:
//
//   angle    — which signal dominates: up = top, down = bottom,
//              unusual volume = left, high volatility = right; tilted toward
//              the secondary signal (e.g. a rise on heavy volume leans left).
//   distance — how strong it is. Calm stocks sit near the centre; the
//              strongest signals sit at the outer ring.
//
// A few relaxation passes push overlapping dots apart, and labels are placed
// greedily (strongest first) so they never overlap — a stock whose label
// doesn't fit is still on the radar and shows everything on hover.

import { useMemo, useState } from 'react';
import { formatPct, formatPrice, formatRatio } from './format';

const SIZE = 560;
const C = SIZE / 2;
const R = 246; // outer ring radius
const CORE = 50; // dark centre disc

export const KIND_COLOR = {
  up: 'var(--sig-up)',
  down: 'var(--sig-down)',
  volume: 'var(--sig-volume)',
  volatility: 'var(--sig-volatility)',
  watch: 'var(--sig-watch)',
  normal: 'var(--sig-normal)',
};

const DOT_R = { critical: 12, high: 10.5, moderate: 9, watch: 7.5, normal: 4.5 };

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function basePosition(s) {
  const h = hash(s.symbol);
  const jitter = ((h % 1000) / 1000 - 0.5) * 2; // -1..1
  const jitter2 = (((h >>> 10) % 1000) / 1000 - 0.5) * 2;
  const st = s.strengths || { up: 0, down: 0, volume: 0, volatility: 0 };
  const strength = s.strength || 0;
  const zn = clamp((s.z || 0) / 1.5, -1, 1);
  const lean = clamp(st.volatility - st.volume, -1, 1); // + right, - left

  let angle;
  if (s.kind === 'normal' && strength < 0.15) {
    angle = (h % 360); // calm: anywhere, near the centre
  } else {
    switch (s.dominant) {
      case 'up': angle = 90 - lean * 35; break;
      case 'down': angle = -90 + lean * 35; break;
      case 'volume': angle = 180 - zn * 35; break;
      default: angle = zn * 35; // volatility
    }
    angle += jitter * (s.kind === 'normal' ? 28 : 12);
  }

  const rFrac = s.kind === 'normal'
    ? 0.33 + Math.min(strength, 0.67) * 0.3 + jitter2 * 0.04
    : 0.42 + Math.min(strength / 2.5, 1) * 0.5 + jitter2 * 0.02;
  const rad = (angle * Math.PI) / 180;
  const dist = clamp(rFrac, 0.3, 0.94) * R;
  return { x: C + Math.cos(rad) * dist, y: C - Math.sin(rad) * dist };
}

function layout(stocks) {
  const pts = stocks.map((s) => ({ s, r: DOT_R[s.tier] || DOT_R.normal, ...basePosition(s) }));
  // Relaxation: separate overlapping dots, keep them inside the ring and
  // outside the centre disc.
  for (let iter = 0; iter < 40; iter++) {
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const a = pts[i];
        const b = pts[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.01;
        const min = a.r + b.r + 6;
        if (d < min) {
          const push = (min - d) / 2;
          const ux = dx / d;
          const uy = dy / d;
          a.x -= ux * push; a.y -= uy * push;
          b.x += ux * push; b.y += uy * push;
        }
      }
    }
    for (const p of pts) {
      const dx = p.x - C;
      const dy = p.y - C;
      const d = Math.hypot(dx, dy) || 0.01;
      const max = R - p.r - 4;
      const min = CORE + p.r + 10;
      if (d > max) { p.x = C + (dx / d) * max; p.y = C + (dy / d) * max; }
      if (d < min) { p.x = C + (dx / d) * min; p.y = C + (dy / d) * min; }
    }
  }
  return pts;
}

function valueLine(s) {
  if (s.kind === 'volume' || (s.kind === 'watch' && s.dominant === 'volume')) {
    return `Vol ${formatRatio(s.volumeRatio)}`;
  }
  return formatPct(s.changePct);
}

const LABEL_W = 92;
const LABEL_H = 32;

function placeLabels(pts, maxLabels) {
  const boxes = [];
  const overlaps = (b) => boxes.some((o) => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y)
    || pts.some((p) => {
      // keep labels off other dots
      const cx = clamp(p.x, b.x, b.x + b.w);
      const cy = clamp(p.y, b.y, b.y + b.h);
      return Math.hypot(p.x - cx, p.y - cy) < p.r + 1 && !(p === b.owner);
    });
  const labelled = new Map();
  const candidates = pts
    .filter((p) => p.s.kind !== 'normal')
    .sort((a, b) => (b.s.strength || 0) - (a.s.strength || 0))
    .slice(0, maxLabels);
  for (const p of candidates) {
    const gap = p.r + 6;
    const options = [
      { x: p.x + gap, y: p.y - LABEL_H / 2, anchor: 'start' },
      { x: p.x - gap - LABEL_W, y: p.y - LABEL_H / 2, anchor: 'end' },
      { x: p.x - LABEL_W / 2, y: p.y - gap - LABEL_H, anchor: 'middle' },
      { x: p.x - LABEL_W / 2, y: p.y + gap, anchor: 'middle' },
    ];
    if (p.x > C + R * 0.45) options.unshift(options.splice(1, 1)[0]); // prefer left near the right edge
    for (const o of options) {
      const box = { x: o.x, y: o.y, w: LABEL_W, h: LABEL_H, owner: p };
      if (box.x < 4 || box.x + box.w > SIZE - 4 || box.y < 4 || box.y + box.h > SIZE - 4) continue;
      if (!overlaps(box)) {
        boxes.push(box);
        labelled.set(p.s.symbol, o);
        break;
      }
    }
  }
  return labelled;
}

// GPS-beacon rings: three staggered rings on a 3s loop, so a fresh ring
// leaves the dot every second. A per-stock phase offset (from the symbol)
// keeps the radar from pulsing in lockstep. Critical/high signals ping
// wider; "watch" stocks ping softer.
function Pings({ r, color, tier, symbol }) {
  const phase = (hash(symbol) % 1000) / 1000;
  const variant = tier === 'critical' || tier === 'high' ? ' rc__ping--strong' : tier === 'watch' ? ' rc__ping--soft' : '';
  return [0, 1, 2].map((i) => (
    <circle
      key={i}
      r={r}
      className={`rc__ping${variant}`}
      style={{ stroke: color, animationDelay: `${i + phase}s` }}
    />
  ));
}

export function RadarChart({ stocks, centerTop = 'MARKET', centerBottom = 'LIVE', liveCenter = true, onSelect, highlighted }) {
  const [hover, setHover] = useState(null);
  const pts = useMemo(() => layout(stocks), [stocks]);
  const labels = useMemo(() => placeLabels(pts, 10), [pts]);

  // Draw calm dots first so signals sit on top.
  const ordered = [...pts].sort((a, b) => (a.s.strength || 0) - (b.s.strength || 0));
  const hovered = hover ? pts.find((p) => p.s.symbol === hover) : null;

  return (
    <div className="rc">
      <svg className="rc__svg" viewBox={`0 0 ${SIZE} ${SIZE}`} role="group" aria-label="Market radar chart">
        <defs>
          {[
            ['up', 'var(--sig-up)'],
            ['down', 'var(--sig-down)'],
            ['volume', 'var(--sig-volume)'],
            ['volatility', 'var(--sig-volatility)'],
          ].map(([id, color]) => (
            <radialGradient key={id} id={`rc-wash-${id}`} cx={C} cy={C} r={R} gradientUnits="userSpaceOnUse">
              <stop offset="0.2" style={{ stopColor: color, stopOpacity: 0.02 }} />
              <stop offset="1" style={{ stopColor: color, stopOpacity: 0.12 }} />
            </radialGradient>
          ))}
        </defs>

        <circle cx={C} cy={C} r={R} className="rc__bed" />
        {/* Directional washes: top up, bottom down, left volume, right volatility */}
        {[
          ['up', 45, 135],
          ['volatility', -45, 45],
          ['down', 225, 315],
          ['volume', 135, 225],
        ].map(([id, a0, a1]) => {
          const p = (a) => [C + Math.cos((a * Math.PI) / 180) * R, C - Math.sin((a * Math.PI) / 180) * R];
          const [x0, y0] = p(a0);
          const [x1, y1] = p(a1);
          return <path key={id} d={`M${C},${C} L${x0},${y0} A${R},${R} 0 0 0 ${x1},${y1} Z`} fill={`url(#rc-wash-${id})`} />;
        })}

        {[0.25, 0.5, 0.75, 1].map((f) => (
          <circle key={f} cx={C} cy={C} r={R * f} className="rc__ring" />
        ))}
        <line x1={C - R} y1={C} x2={C + R} y2={C} className="rc__axis" />
        <line x1={C} y1={C - R} x2={C} y2={C + R} className="rc__axis" />

        {ordered.map((p) => {
          const { s } = p;
          const color = KIND_COLOR[s.kind] || KIND_COLOR.normal;
          const isHover = hover === s.symbol || highlighted === s.symbol;
          const dim = hover && !isHover;
          return (
            <g
              key={s.symbol}
              className={`rc__pt rc__pt--${s.kind}${isHover ? ' is-hover' : ''}${dim ? ' is-dim' : ''}`}
              transform={`translate(${p.x},${p.y})`}
              tabIndex={0}
              role="button"
              aria-label={`${s.symbol}: ${s.headline}, ${formatPct(s.changePct)}`}
              onMouseEnter={() => setHover(s.symbol)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(s.symbol)}
              onBlur={() => setHover(null)}
              onClick={() => onSelect(s.symbol)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(s.symbol);
                }
              }}
            >
              <circle r={Math.max(p.r + 8, 14)} className="rc__hit" />
              {s.kind !== 'normal' && <Pings r={p.r} color={color} tier={s.tier} symbol={s.symbol} />}
              {s.kind !== 'normal' && <circle r={p.r * 2.1} className="rc__halo" style={{ fill: color }} />}
              <circle r={p.r} className="rc__dot" style={{ fill: color }} />
              {s.inWatchlist && <circle r={p.r + 3.5} className="rc__mine" />}
            </g>
          );
        })}

        {pts.map((p) => {
          const o = labels.get(p.s.symbol);
          if (!o) return null;
          const tx = o.anchor === 'start' ? o.x : o.anchor === 'end' ? o.x + LABEL_W : o.x + LABEL_W / 2;
          const dir = p.s.kind === 'down' || (p.s.changePct < 0 && p.s.kind !== 'volume') ? 'down' : p.s.kind === 'volume' ? 'volume' : p.s.kind === 'up' ? 'up' : 'neutral';
          return (
            <text key={`l-${p.s.symbol}`} className={`rc__label${hover && hover !== p.s.symbol ? ' is-dim' : ''}`} x={tx} y={o.y + 13} textAnchor={o.anchor}>
              <tspan className="rc__label-sym">{p.s.symbol}</tspan>
              <tspan x={tx} dy="15" className={`rc__label-val rc__label-val--${dir}`}>{valueLine(p.s)}</tspan>
            </text>
          );
        })}

        {liveCenter && [0, 1, 2].map((i) => (
          <circle key={`core-ping-${i}`} cx={C} cy={C} r={CORE} className="rc__core-ping" style={{ animationDelay: `${i}s` }} />
        ))}
        <circle cx={C} cy={C} r={CORE + 10} className="rc__core-ring" />
        <circle cx={C} cy={C} r={CORE} className="rc__core" />
        <path
          d={`M${C - 12},${C - 20} h6 l3,-6 l5,12 l3,-6 h7`}
          className="rc__core-icon"
        />
        <text x={C} y={C + 5} textAnchor="middle" className="rc__core-top">{centerTop}</text>
        <text x={C} y={C + 23} textAnchor="middle" className={`rc__core-bottom${liveCenter ? ' is-live' : ''}`}>{centerBottom}</text>
      </svg>

      {hovered && (
        <div
          className={`rc__tip${hovered.x > C ? ' rc__tip--left' : ''}`}
          style={{ left: `${(hovered.x / SIZE) * 100}%`, top: `${(hovered.y / SIZE) * 100}%` }}
          role="tooltip"
        >
          <div className="rc__tip-head">
            <strong>{hovered.s.symbol}</strong>
            {hovered.s.inWatchlist && <span className="rc__tip-mine">In watchlist</span>}
          </div>
          {hovered.s.name && hovered.s.name !== hovered.s.symbol && <div className="rc__tip-name">{hovered.s.name}</div>}
          <div className="rc__tip-row">
            <span>{formatPrice(hovered.s.price)}</span>
            <span className={hovered.s.changePct >= 0 ? 'is-up' : 'is-down'}>{formatPct(hovered.s.changePct, 2)}</span>
          </div>
          <div className="rc__tip-row rc__tip-row--muted">
            <span>Volume vs avg</span>
            <span>{formatRatio(hovered.s.volumeRatio)}</span>
          </div>
          <div className="rc__tip-why">{hovered.s.reason}</div>
          <div className="rc__tip-cta">Click for details</div>
        </div>
      )}
    </div>
  );
}
