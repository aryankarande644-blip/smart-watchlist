-- migrations/005_baseline_daily_history.sql
--
-- Market Radar dashboard (Live / 1D / 1W / 1M ranges) needs a short, dated
-- daily history per symbol: the previous close for "Live", the last
-- completed session for "1D", and the close ~5 / ~21 sessions back for
-- "1W" / "1M". sparkline_closes only keeps 7 undated closes, so it can't
-- answer "which close is the previous session's?" or reach back a month.
--
-- Same write model as sparkline_closes: captured at baseline-compute time,
-- bounded (<= ~23 entries), always overwritten, never grows.
-- Shape: [{ "date": "YYYY-MM-DD" | null, "close": number, "volume": number }]
-- oldest first.

ALTER TABLE baseline ADD COLUMN IF NOT EXISTS daily_history JSONB;
