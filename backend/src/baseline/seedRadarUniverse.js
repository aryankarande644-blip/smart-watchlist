// src/baseline/seedRadarUniverse.js
//
// Real gap found while building the Market Radar dashboard: a baseline row is
// only ever created when a user ADDS a symbol (routes/watchlist.js). Radar
// universe symbols nobody watches therefore had no baseline — and because
// snapshot.symbol is FK-bound to baseline, the poller's per-cycle upsert for
// them failed (caught and logged per symbol), so the radar silently had
// nothing to score for most of its universe.
//
// On boot, make sure every universe symbol has a baseline row, and compute
// the ones that are new, stuck 'pending', 'failed', or missing the dated
// daily history the dashboard's ranges need (migration 005 backfill).
// Sequential and fire-and-forget: it runs once after listen(), never blocks
// requests, and each symbol is isolated — computeBaselineForSymbol records
// its own failures, and the daily refresher retries 'failed' rows.

const repo = require('../db/repository');
const { computeBaselineForSymbol } = require('./computeBaseline');
const { RADAR_UNIVERSE } = require('../marketData/radarUniverse');

async function seedRadarUniverse({ marketDataClient, logger = console, symbols = RADAR_UNIVERSE } = {}) {
  let computed = 0;
  for (const symbol of symbols) {
    try {
      const { created } = await repo.ensureBaselineExists(symbol);
      const row = await repo.getBaseline(symbol);
      const needs =
        created ||
        !row ||
        row.status === 'pending' ||
        row.status === 'failed' ||
        !Array.isArray(row.daily_history) || row.daily_history.length === 0;
      if (needs) {
        await computeBaselineForSymbol(symbol, marketDataClient, logger);
        computed += 1;
      }
    } catch (err) {
      logger.error(JSON.stringify({ event: 'radar_seed_error', symbol, message: err.message }));
    }
  }
  logger.log(JSON.stringify({ event: 'radar_universe_seeded', total: symbols.length, computed }));
  return { computed };
}

module.exports = { seedRadarUniverse };
