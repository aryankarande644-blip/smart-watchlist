// src/marketData/radarUniverse.js
//
// Market Radar universe: a fixed, curated set of well-known, liquid NSE
// large-caps (all Nifty 50 constituents). These are the symbols the radar
// scores — the "what's moving right now, market-wide" surface, distinct from
// any one user's watchlist.
//
// Every symbol here is a plain .NS equity (NSE), so the existing provider
// logic applies as-is. This list must NOT include the index names (NIFTY /
// SENSEX live in indexSymbols.js and are handled by the ticker strip), and
// must not include any symbol Yahoo mislabels (see §8 bug #12 — CEAT is
// deliberately excluded because Yahoo serves it as a MUTUALFUND placeholder).
//
// The poller merges this universe into the SAME 30-second cycle as watched
// symbols (deduped), so each radar symbol gets a fresh per-cycle snapshot
// with no extra resilience surface — see HANDOFF §6 and §10 item 8.
//
// Each entry carries a sector so the Market Radar dashboard can filter by
// category (Banking / IT / Auto / FMCG / Energy / Pharma). Sectors that
// don't map to a dashboard category (Telecom, Infra, ...) still appear under
// "All Stocks" and "Nifty 50".

const RADAR_STOCKS = [
  { symbol: 'RELIANCE', name: 'Reliance Industries', sector: 'Energy' },
  { symbol: 'TCS', name: 'Tata Consultancy Services', sector: 'IT' },
  { symbol: 'HDFCBANK', name: 'HDFC Bank', sector: 'Banking' },
  { symbol: 'INFY', name: 'Infosys', sector: 'IT' },
  { symbol: 'ICICIBANK', name: 'ICICI Bank', sector: 'Banking' },
  { symbol: 'SBIN', name: 'State Bank of India', sector: 'Banking' },
  { symbol: 'HINDUNILVR', name: 'Hindustan Unilever', sector: 'FMCG' },
  { symbol: 'ITC', name: 'ITC', sector: 'FMCG' },
  { symbol: 'BHARTIARTL', name: 'Bharti Airtel', sector: 'Telecom' },
  { symbol: 'KOTAKBANK', name: 'Kotak Mahindra Bank', sector: 'Banking' },
  { symbol: 'LT', name: 'Larsen & Toubro', sector: 'Infra' },
  { symbol: 'AXISBANK', name: 'Axis Bank', sector: 'Banking' },
  { symbol: 'ASIANPAINT', name: 'Asian Paints', sector: 'Consumer' },
  { symbol: 'MARUTI', name: 'Maruti Suzuki', sector: 'Auto' },
  { symbol: 'WIPRO', name: 'Wipro', sector: 'IT' },
  { symbol: 'SUNPHARMA', name: 'Sun Pharmaceutical', sector: 'Pharma' },
  { symbol: 'TITAN', name: 'Titan Company', sector: 'Consumer' },
  { symbol: 'ULTRACEMCO', name: 'UltraTech Cement', sector: 'Materials' },
  { symbol: 'BAJFINANCE', name: 'Bajaj Finance', sector: 'Banking' },
  { symbol: 'NESTLEIND', name: 'Nestle India', sector: 'FMCG' },
  // Added for the Market Radar dashboard so every category has enough names
  // to be useful (Auto and Pharma had one stock each).
  { symbol: 'HCLTECH', name: 'HCL Technologies', sector: 'IT' },
  { symbol: 'TECHM', name: 'Tech Mahindra', sector: 'IT' },
  { symbol: 'BAJAJ-AUTO', name: 'Bajaj Auto', sector: 'Auto' },
  { symbol: 'EICHERMOT', name: 'Eicher Motors', sector: 'Auto' },
  { symbol: 'CIPLA', name: 'Cipla', sector: 'Pharma' },
  { symbol: 'DRREDDY', name: "Dr. Reddy's Laboratories", sector: 'Pharma' },
  { symbol: 'ONGC', name: 'Oil & Natural Gas Corp', sector: 'Energy' },
  { symbol: 'NTPC', name: 'NTPC', sector: 'Energy' },
  { symbol: 'POWERGRID', name: 'Power Grid Corp', sector: 'Energy' },
  { symbol: 'BRITANNIA', name: 'Britannia Industries', sector: 'FMCG' },
  { symbol: 'ADANIENT', name: 'Adani Enterprises', sector: 'Diversified' },
];

const RADAR_UNIVERSE = RADAR_STOCKS.map((s) => s.symbol);
const RADAR_STOCK_BY_SYMBOL = Object.fromEntries(RADAR_STOCKS.map((s) => [s.symbol, s]));

module.exports = { RADAR_UNIVERSE, RADAR_STOCKS, RADAR_STOCK_BY_SYMBOL };
