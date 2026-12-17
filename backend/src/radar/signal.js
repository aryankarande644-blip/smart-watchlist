// src/radar/signal.js
//
// Pure, testable classification behind the Market Radar dashboard. Given one
// symbol's cached data (baseline stats, dated daily history, latest snapshot)
// and a time range, it answers: how far did it move, how unusual is that for
// THIS stock, is volume elevated, are its swings widening — and therefore
// which radar signal (if any) it deserves.
//
// Same normalize-against-its-own-baseline idea as diffEngine.js: a move is
// measured in multiples of the stock's typical daily volatility, scaled by
// sqrt(sessions) for multi-day ranges. No I/O; nothing here fetches.
//
// Four signal dimensions, each normalised so that 1.0 == "crosses the
// signal threshold":
//   up / down   : z = move / (sigma * sqrt(N));       threshold |z| = 1.5
//                 (1.5 is diffEngine's MEANINGFUL_THRESHOLD)
//   volume      : volume / average volume;             threshold 1.5x
//   volatility  : RMS of recent daily returns / sigma; threshold 1.6x
// The strongest dimension wins. >= 1 is a signal, 0.67..1 is "watch"
// (approaching a threshold), below that is normal activity.

const { MIN_VOLATILITY, MEANINGFUL_THRESHOLD } = require('../diffEngine');

const RANGES = {
  live: { sessions: 1, label: 'prev close' },
  '1d': { sessions: 1, label: 'prior session' },
  '1w': { sessions: 5, label: '1 week ago' },
  '1m': { sessions: 21, label: '1 month ago' },
};

const VOLUME_THRESHOLD = 1.5;
const VOLATILITY_THRESHOLD = 1.6;
const WATCH_FLOOR = 0.67;

function istDate(value) {
  const t = new Date(value).getTime();
  if (Number.isNaN(t)) return null;
  return new Date(t + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

function num(v) {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function mean(arr) {
  return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;
}

function round(v, d = 2) {
  if (v === null || v === undefined || !Number.isFinite(v)) return null;
  const f = 10 ** d;
  return Math.round(v * f) / f;
}

// Normalised daily candles, oldest first. Prefers the dated daily_history;
// falls back to the undated 7-point sparkline so a baseline computed before
// migration 005 still works for Live/1D/1W.
function candlesFrom(row) {
  const hist = Array.isArray(row.daily_history) ? row.daily_history : null;
  if (hist && hist.length) {
    return hist
      .map((c) => ({ date: c.date || null, close: num(c.close), volume: num(c.volume) }))
      .filter((c) => c.close !== null && c.close > 0);
  }
  const spark = Array.isArray(row.sparkline_closes) ? row.sparkline_closes : [];
  return spark
    .map((c) => ({ date: null, close: num(c), volume: null }))
    .filter((c) => c.close !== null && c.close > 0);
}

/**
 * Builds the current price and the completed-session closes that precede it.
 * With a snapshot, prior sessions are the candles dated BEFORE the snapshot's
 * IST day (after the evening baseline refresh the history already contains
 * today's close, which must not be used as "previous close"). Without a
 * snapshot (market closed, never polled yet) the latest completed close
 * stands in for the current price.
 */
function currentAndPrior(row, candles) {
  const snapPrice = num(row.current_price);
  // Market closed: trust the dated history, not the snapshot. While the
  // market is closed the poller re-upserts each snapshot's OLD price just to
  // flag it closed, which also resets fetched_at to now() — so a price last
  // polled days ago (e.g. the host slept through market hours) looks like
  // today's and would be compared against the wrong previous close. Found
  // live in production: INFY showed +7.1% on a day it closed -2.9%.
  const useSnapshot = snapPrice !== null && !(row.market_closed && candles.length >= 2);
  if (useSnapshot) {
    const snapDay = row.snapshot_fetched_at ? istDate(row.snapshot_fetched_at) : null;
    const dated = snapDay && candles.length && candles[candles.length - 1].date;
    const prior = dated ? candles.filter((c) => c.date && c.date < snapDay) : candles;
    return {
      price: snapPrice,
      volume: num(row.current_volume),
      prior,
      basis: 'snapshot',
    };
  }
  if (candles.length < 2) return null;
  const last = candles[candles.length - 1];
  return { price: last.close, volume: last.volume, prior: candles.slice(0, -1), basis: 'last_close' };
}

function rmsReturns(closes) {
  const rets = [];
  for (let i = 1; i < closes.length; i++) rets.push((closes[i] - closes[i - 1]) / closes[i - 1]);
  if (!rets.length) return null;
  return Math.sqrt(rets.reduce((a, r) => a + r * r, 0) / rets.length);
}

function classify({ z, volumeRatio, volatilityRatio, isStale }) {
  const strengths = {
    up: z !== null ? Math.max(z, 0) / MEANINGFUL_THRESHOLD : 0,
    down: z !== null ? Math.max(-z, 0) / MEANINGFUL_THRESHOLD : 0,
    volume: volumeRatio !== null ? Math.max(0, (volumeRatio - 1) / (VOLUME_THRESHOLD - 1)) : 0,
    volatility: volatilityRatio !== null ? Math.max(0, (volatilityRatio - 1) / (VOLATILITY_THRESHOLD - 1)) : 0,
  };
  let dominant = 'up';
  for (const k of Object.keys(strengths)) if (strengths[k] > strengths[dominant]) dominant = k;
  const strength = strengths[dominant];

  // Stale data never produces a fresh signal (same rule as computeDiff).
  if (isStale) return { strengths, dominant, strength, kind: 'normal', tier: 'normal' };

  if (strength >= 1) {
    const tier = strength >= 2 ? 'critical' : strength >= 1.5 ? 'high' : 'moderate';
    return { strengths, dominant, strength, kind: dominant, tier };
  }
  if (strength >= WATCH_FLOOR) return { strengths, dominant, strength, kind: 'watch', tier: 'watch' };
  return { strengths, dominant, strength, kind: 'normal', tier: 'normal' };
}

function describe({ kind, dominant, tier, z, changePct, volumeRatio, volatilityRatio, refLabel, isStale, basis }) {
  const vol = volumeRatio !== null ? `${volumeRatio.toFixed(1)}×` : null;
  const swing = volatilityRatio !== null ? `${volatilityRatio.toFixed(1)}×` : null;
  const heavy = volumeRatio !== null && volumeRatio >= VOLUME_THRESHOLD;
  let headline;
  let badge;

  switch (kind) {
    case 'up':
      headline = z >= 3 ? 'Strong breakout' : heavy ? 'Rising on heavy volume' : 'Moving higher';
      badge = tier === 'moderate' ? 'Upward Move' : 'High Momentum';
      break;
    case 'down':
      headline = z <= -3 ? 'Sharp move down' : heavy ? 'Falling with volume' : 'Drifting lower';
      badge = tier === 'moderate' ? 'Downward Move' : 'Bearish Momentum';
      break;
    case 'volume':
      headline = `Volume ${vol} average`;
      badge = 'Volume Surge';
      break;
    case 'volatility':
      headline = `Swings ${swing} its normal range`;
      badge = 'High Volatility';
      break;
    case 'watch':
      if (dominant === 'up') { headline = 'Near breakout level'; badge = 'Watch'; }
      else if (dominant === 'down') { headline = 'Near breakdown level'; badge = 'Watch'; }
      else if (dominant === 'volume') { headline = `Volume building (${vol})`; badge = 'Volume Building'; }
      else { headline = 'Swings widening'; badge = 'Watch'; }
      break;
    default:
      headline = isStale ? 'Data delayed' : 'No unusual activity';
      badge = null;
  }

  const parts = [];
  if (changePct !== null) {
    const dir = changePct >= 0 ? 'Up' : 'Down';
    let s = `${dir} ${Math.abs(changePct).toFixed(2)}% vs ${refLabel}`;
    if (z !== null) s += ` — ${Math.abs(z).toFixed(1)}× its typical move`;
    parts.push(s + '.');
  }
  if (vol) parts.push(`Volume ${vol} its average.`);
  if (swing && volatilityRatio >= 1.2) parts.push(`Recent swings ${swing} normal.`);
  if (basis === 'last_close') parts.push('Market closed — based on the last completed session.');
  if (isStale) parts.push('Latest quote is delayed, so no signal is raised.');

  return { headline, badge, reason: parts.join(' ') };
}

/**
 * @param {object} row   repository.getRadarMapData row
 * @param {string} range 'live' | '1d' | '1w' | '1m'
 * @returns {object|null} null when there's not enough data to say anything
 */
function buildRadarSignal(row, range = 'live') {
  const cfg = RANGES[range] || RANGES.live;
  const sigma = Math.max(num(row.typical_daily_volatility) || 0, MIN_VOLATILITY);
  const avgVolume = num(row.avg_volume);
  const candles = candlesFrom(row);
  const isStale = Boolean(row.is_stale);
  const marketClosed = row.current_price === null || row.current_price === undefined ? true : Boolean(row.market_closed);

  let price;
  let ref;
  let sessions;
  let volumeRatio = null;
  let volume = null;
  let windowCloses;
  let basis;

  if (range === '1d') {
    // The last COMPLETED session vs the one before it.
    if (candles.length < 2) return null;
    const last = candles[candles.length - 1];
    const prev = candles[candles.length - 2];
    price = last.close;
    ref = prev.close;
    sessions = 1;
    basis = 'last_close';
    volume = last.volume;
    const priorVols = candles.slice(0, -1).map((c) => c.volume).filter((v) => v !== null && v > 0);
    const avg = mean(priorVols.slice(-20));
    if (last.volume && avg) volumeRatio = last.volume / avg;
    windowCloses = candles.slice(-6).map((c) => c.close);
  } else {
    const cp = currentAndPrior(row, candles);
    if (!cp || !cp.prior.length) return null;
    price = cp.price;
    basis = cp.basis;
    volume = cp.volume;
    const n = Math.min(cfg.sessions, cp.prior.length);
    ref = cp.prior[cp.prior.length - n].close;
    sessions = n;
    if (range === 'live') {
      if (cp.volume !== null && avgVolume) volumeRatio = cp.volume / avgVolume;
    } else if (range === '1w') {
      const vols = [...cp.prior.map((c) => c.volume)].filter((v) => v !== null && v > 0);
      const recent = mean(vols.slice(-5));
      const before = mean(vols.slice(0, -5));
      if (recent && before) volumeRatio = recent / before;
    }
    // 1M: no longer-run volume reference is stored, so volume stays null.
    const lookback = range === '1m' ? 21 : 5;
    windowCloses = [...cp.prior.slice(-lookback).map((c) => c.close), price];
  }

  if (!ref) return null;
  const change = (price - ref) / ref;
  const changePct = change * 100;
  const z = change / (sigma * Math.sqrt(sessions));
  const rms = rmsReturns(windowCloses);
  const volatilityRatio = rms !== null ? rms / sigma : null;

  const cls = classify({ z, volumeRatio, volatilityRatio, isStale });
  const text = describe({
    ...cls, z, changePct, volumeRatio, volatilityRatio, refLabel: cfg.label, isStale, basis,
  });

  return {
    price: round(price, 2),
    previous: round(ref, 2),
    changePct: round(changePct, 2),
    z: round(z, 2),
    volumeRatio: round(volumeRatio, 2),
    volatilityRatio: round(volatilityRatio, 2),
    volume,
    strengths: {
      up: round(cls.strengths.up, 3),
      down: round(cls.strengths.down, 3),
      volume: round(cls.strengths.volume, 3),
      volatility: round(cls.strengths.volatility, 3),
    },
    dominant: cls.dominant,
    strength: round(cls.strength, 3),
    kind: cls.kind,
    tier: cls.tier,
    headline: text.headline,
    badge: text.badge,
    reason: text.reason,
    basis,
    isStale,
    marketClosed,
  };
}

module.exports = { buildRadarSignal, classify, RANGES, VOLUME_THRESHOLD, VOLATILITY_THRESHOLD, WATCH_FLOOR };
