// src/format.js — shared display formatters for the Market Radar dashboard.

export function formatPrice(price) {
  if (price === null || price === undefined) return '—';
  return `₹${Number(price).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatPct(pct, digits = 1) {
  if (pct === null || pct === undefined) return '—';
  return `${pct >= 0 ? '+' : ''}${pct.toFixed(digits)}%`;
}

export function formatRatio(r) {
  if (r === null || r === undefined) return '—';
  return `${r.toFixed(1)}×`;
}

export function formatVolume(volume) {
  if (volume === null || volume === undefined) return '—';
  if (volume >= 1e7) return `${(volume / 1e7).toFixed(1)} Cr`;
  if (volume >= 1e5) return `${(volume / 1e5).toFixed(1)} L`;
  return Math.round(volume).toLocaleString('en-IN');
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  const date = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const time = d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  return `${date}, ${time}`;
}

export function initialsFor(email) {
  if (!email) return '?';
  const local = String(email).split('@')[0].trim();
  const parts = local.split(/[._-]+/).filter(Boolean);
  const letters = parts.length >= 2 ? parts[0][0] + parts[1][0] : local.slice(0, 2);
  return (letters || '?').toUpperCase();
}
