// src/baseline/computeBaseline.js
const repo = require('../db/repository');

// Standard deviation of daily returns, as the "typical daily volatility"
// measure — this is the number the diff engine divides by, so it must
// never be allowed to come out as exactly 0 or negative (the repository/
// diffEngine floor is a second line of defense, this is the first).
function computeVolatilityAndVolume(candles) {
  const closes = candles.map((c) => c.close);
  const volumes = candles.map((c) => c.volume);

  const returns = [];
  for (let i = 1; i < closes.length; i++) {
    returns.push((closes[i] - closes[i - 1]) / closes[i - 1]);
  }

  const meanReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance = returns.reduce((a, r) => a + (r - meanReturn) ** 2, 0) / returns.length;
  const typicalDailyVolatility = Math.sqrt(variance);

  const avgVolume = volumes.reduce((a, v) => a + v, 0) / volumes.length;

  return { typicalDailyVolatility, avgVolume: Math.round(avgVolume) }; // avg_volume is BIGINT in Postgres — must be an integer
}

// Triggered once when a symbol is FIRST added by anyone (see ensureBaselineExists's
// `created` flag in the watchlist route) — computes real stats from historical
// data and moves the baseline from 'pending' to 'ready' (or 'low_confidence'
// if too little history exists, or 'failed' after exhausting retries).
async function computeBaselineForSymbol(symbol, marketDataClient, logger = console) {
  const LOOKBACK_DAYS = 20;
  // Market Radar's 1M range compares against the close ~21 sessions back, so
  // we fetch a few extra sessions in the SAME history call. The baseline
  // statistics still use only the most recent LOOKBACK_DAYS, unchanged.
  const HISTORY_DAYS = 23;
  const MIN_USABLE_DAYS = 5; // below this, don't even attempt — too noisy to be meaningful

  try {
    const history = await marketDataClient.fetchHistorical(symbol, HISTORY_DAYS);
    const candles = Array.isArray(history) ? history.slice(-LOOKBACK_DAYS) : history;

    if (!candles || candles.length < MIN_USABLE_DAYS) {
      await repo.markBaselineFailed(symbol);
      logger.error(JSON.stringify({ event: 'baseline_insufficient_history', symbol, daysAvailable: candles?.length ?? 0 }));
      return;
    }

    // Dated daily history for the radar's Live/1D/1W/1M ranges — bounded
    // and always overwritten, same as sparklineCloses below.
    const dailyHistory = history.map((c) => ({
      date: c.date || null,
      close: Math.round(c.close * 100) / 100,
      volume: typeof c.volume === 'number' ? c.volume : 0,
    }));

    const { typicalDailyVolatility, avgVolume } = computeVolatilityAndVolume(candles);
    const lowConfidence = candles.length < LOOKBACK_DAYS;

    // Sparkline data: the last <=7 completed closing prices, captured here
    // (before the candles are discarded) and stored on the baseline row.
    // Bounded and always overwritten — never grows over time, and the
    // frontend never needs to re-fetch history just to draw 7 dots.
    const sparklineCloses = candles
      .slice(-7)
      .map((c) => Math.round(c.close * 100) / 100);

    await repo.markBaselineReady(symbol, {
      typicalDailyVolatility,
      avgVolume,
      historyDaysUsed: candles.length,
      lowConfidence,
      sparklineCloses,
      dailyHistory,
    });

    logger.log(JSON.stringify({ event: 'baseline_computed', symbol, typicalDailyVolatility, avgVolume, daysUsed: candles.length, lowConfidence, sparklineCloses }));
  } catch (err) {
    await repo.markBaselineFailed(symbol);
    logger.error(JSON.stringify({ event: 'baseline_computation_failed', symbol, message: err.message }));
  }
}

module.exports = { computeBaselineForSymbol, computeVolatilityAndVolume };
