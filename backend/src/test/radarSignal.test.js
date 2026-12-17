// src/test/radarSignal.test.js — pure tests for radar/signal.js (no DB).
const { buildRadarSignal } = require('../radar/signal');

let passed = 0, failed = 0;
function assertTrue(name, condition, detail) {
  if (condition) { passed++; console.log(`PASS  ${name}`); }
  else { failed++; console.log(`FAIL  ${name}  (${JSON.stringify(detail)})`); }
}

// 23 quiet sessions around 100, dated consecutive weekdays ending 2026-12-16.
function history({ closes, volume = 100000 } = {}) {
  const cs = closes || Array.from({ length: 23 }, (_, i) => 100 + (i % 2 ? -0.5 : 0.5));
  const dates = [];
  const d = new Date('2026-12-16T00:00:00Z');
  while (dates.length < cs.length) {
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) dates.unshift(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return cs.map((close, i) => ({ date: dates[i], close, volume }));
}

function row(over = {}) {
  return {
    symbol: 'TEST',
    baseline_status: 'ready',
    typical_daily_volatility: 0.01, // 1% typical daily move
    avg_volume: 100000,
    sparkline_closes: [100, 100, 100, 100, 100, 100, 100],
    daily_history: history(),
    current_price: 100,
    current_volume: 100000,
    snapshot_fetched_at: '2026-12-17T06:00:00Z', // 11:30 IST on the 17th
    is_stale: false,
    market_closed: false,
    ...over,
  };
}

// 1. Quiet stock -> normal
{
  const s = buildRadarSignal(row({ current_price: 100.2 }), 'live');
  assertTrue('1a. Quiet move is normal', s.kind === 'normal' && s.tier === 'normal', s);
  assertTrue('1b. Live change uses the previous dated close (100.5)', s.previous === 100.5, s);
}

// 2. Strong up move (+4% on 1% vol) -> up, critical
{
  const s = buildRadarSignal(row({ current_price: 104.52 }), 'live');
  assertTrue('2a. +4% on 1% sigma is an up signal', s.kind === 'up', s);
  assertTrue('2b. ...at critical tier', s.tier === 'critical', s);
  assertTrue('2c. changePct is +4.0', Math.abs(s.changePct - 4) < 0.01, s.changePct);
  assertTrue('2d. headline + badge present', s.headline && s.badge === 'High Momentum', s);
}

// 3. Strong down move -> down
{
  const s = buildRadarSignal(row({ current_price: 98 }), 'live');
  assertTrue('3. -2.5% is a down signal', s.kind === 'down', s);
}

// 4. Volume surge without a price move -> volume
{
  const s = buildRadarSignal(row({ current_price: 100.5, current_volume: 220000 }), 'live');
  assertTrue('4a. 2.2x volume, flat price -> volume', s.kind === 'volume', s);
  assertTrue('4b. volumeRatio reported', s.volumeRatio === 2.2, s.volumeRatio);
}

// 5. Approaching threshold -> watch
{
  const s = buildRadarSignal(row({ current_price: 101.7 }), 'live'); // z ~ 1.19
  assertTrue('5. z~1.2 is a watch, not yet a signal', s.kind === 'watch' && s.dominant === 'up', s);
}

// 6. Stale data never raises a signal
{
  const s = buildRadarSignal(row({ current_price: 110, is_stale: true }), 'live');
  assertTrue('6. Stale quote -> normal', s.kind === 'normal' && s.isStale, s);
}

// 7. Snapshot taken AFTER the evening refresh (history already contains
//    today's close) must still compare against the PREVIOUS session.
{
  const h = history();
  h.push({ date: '2026-12-17', close: 104, volume: 100000 });
  const s = buildRadarSignal(row({ daily_history: h, current_price: 104 }), 'live');
  assertTrue('7. Today-in-history is excluded from "previous close"', s.previous === 100.5 && s.kind === 'up', s);
}

// 8. No snapshot (market closed, never polled) -> last completed close
{
  const h = history();
  h[h.length - 1].close = 103;
  const s = buildRadarSignal(row({ daily_history: h, current_price: null, current_volume: null, snapshot_fetched_at: null }), 'live');
  assertTrue('8a. Falls back to the last close as the price', s.price === 103 && s.basis === 'last_close', s);
  assertTrue('8b. ...and flags marketClosed', s.marketClosed === true, s);
}

// 9. 1W compares ~5 sessions back and scales by sqrt(5)
{
  const s = buildRadarSignal(row({ current_price: 104.52 }), '1w');
  const expectedZ = (104.52 - 100.5) / 100.5 / (0.01 * Math.sqrt(5));
  assertTrue('9. 1W z is scaled by sqrt(5)', Math.abs(s.z - expectedZ) < 0.02, { z: s.z, expectedZ });
}

// 10. 1M reaches back 21 sessions; 1D is the last completed session
{
  const closes = Array.from({ length: 23 }, (_, i) => 100 + i * 0.5); // steady climb
  const s = buildRadarSignal(row({ daily_history: history({ closes }), current_price: 111 }), '1m');
  assertTrue('10a. 1M uses the close 21 sessions back', s.previous === closes[closes.length - 21], s);
  const d = buildRadarSignal(row({ daily_history: history({ closes }) }), '1d');
  assertTrue('10b. 1D = last close vs the one before', d.price === 111 && d.previous === 110.5, d);
}

// 11. Not enough history -> null (caller shows "data pending")
{
  const s = buildRadarSignal(row({ daily_history: [], sparkline_closes: [], current_price: null }), 'live');
  assertTrue('11. No usable history -> null', s === null, s);
}

// 12. Market closed: a stale snapshot price (fetched_at bumped to "now" by
//     the poller's closed-market flagging) must NOT be used — the last
//     completed close from the dated history is the truth.
{
  const h = history();
  h.push({ date: '2026-12-17', close: 98, volume: 100000 });
  const s = buildRadarSignal(row({ daily_history: h, current_price: 107, market_closed: true, snapshot_fetched_at: '2026-12-17T17:00:00Z' }), 'live');
  assertTrue('12a. Closed market uses the last close, not the stale snapshot', s.price === 98 && s.basis === 'last_close', s);
  assertTrue('12b. ...compared with the session before it', s.previous === 100.5 && s.kind === 'down', s);
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
