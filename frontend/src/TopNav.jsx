// src/TopNav.jsx
//
// App-wide horizontal navigation: brand, primary tabs, stock search and the
// account menu. Charts / Alerts / News are shown as "coming soon" — they are
// not built yet, so they're visibly disabled rather than leading nowhere.

import { useEffect, useMemo, useRef, useState } from 'react';
import { BrandLogo } from './BrandMark';

const TABS = [
  { id: 'watchlist', label: 'Watchlist' },
  { id: 'radar', label: 'Market Radar' },
  { id: 'charts', label: 'Charts', soon: true },
  { id: 'alerts', label: 'Alerts', soon: true },
  { id: 'news', label: 'News', soon: true },
];

function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.5-3.5" />
    </svg>
  );
}

export function TopNav({ activeView, onNavigate, stocks, onPickStock, onSearchFocus, onAddSymbol, initials, email, onLogout }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [note, setNote] = useState(null);
  const searchRef = useRef(null);
  const menuRef = useRef(null);

  const q = query.trim().toUpperCase();
  const matches = useMemo(() => {
    if (!q) return [];
    return stocks
      .filter((s) => s.symbol.includes(q) || (s.name || '').toUpperCase().includes(q))
      .sort((a, b) => (a.symbol.startsWith(q) ? 0 : 1) - (b.symbol.startsWith(q) ? 0 : 1))
      .slice(0, 6);
  }, [q, stocks]);
  const exact = matches.some((m) => m.symbol === q);
  const options = [...matches.map((m) => ({ type: 'stock', stock: m })), ...(q && !exact && /^[A-Z0-9&-]{1,20}$/.test(q) ? [{ type: 'add', symbol: q }] : [])];

  useEffect(() => {
    function onDoc(e) {
      if (searchRef.current && !searchRef.current.contains(e.target)) setOpen(false);
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  async function choose(opt) {
    setOpen(false);
    setQuery('');
    if (!opt) return;
    if (opt.type === 'stock') {
      onPickStock(opt.stock.symbol);
    } else {
      try {
        await onAddSymbol(opt.symbol);
        setNote(`${opt.symbol} added to your watchlist`);
      } catch (err) {
        setNote(err.code === 'watchlist_full' ? 'Your watchlist is full (30 max).' : `Couldn't find "${opt.symbol}"`);
      }
      setTimeout(() => setNote(null), 3500);
    }
  }

  function onKeyDown(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setCursor((c) => Math.min(c + 1, options.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(c - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(options[cursor] || options[0]); }
    else if (e.key === 'Escape') { setOpen(false); }
  }

  return (
    <header className="topnav">
      <div className="topnav__inner">
        <button type="button" className="topnav__brand" onClick={() => onNavigate('watchlist')} aria-label="TRADEYE home">
          <BrandLogo />
        </button>

        <nav className="topnav__tabs" aria-label="Primary">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`topnav__tab${activeView === t.id ? ' is-active' : ''}`}
              aria-current={activeView === t.id ? 'page' : undefined}
              disabled={t.soon}
              title={t.soon ? 'Coming soon' : undefined}
              onClick={() => !t.soon && onNavigate(t.id)}
            >
              {t.label}
              {t.soon && <span className="topnav__soon">Soon</span>}
            </button>
          ))}
        </nav>

        <div className="topnav__search" ref={searchRef}>
          <SearchIcon />
          <input
            type="search"
            placeholder="Search stocks, indices..."
            value={query}
            onChange={(e) => { setQuery(e.target.value); setOpen(true); setCursor(0); }}
            onFocus={() => { setOpen(true); onSearchFocus?.(); }}
            onKeyDown={onKeyDown}
            aria-label="Search stocks"
            aria-expanded={open && options.length > 0}
            aria-controls="topnav-results"
            role="combobox"
            aria-autocomplete="list"
          />
          {open && options.length > 0 && (
            <ul className="topnav__results" id="topnav-results" role="listbox">
              {options.map((o, i) => (
                <li key={o.type === 'stock' ? o.stock.symbol : `add-${o.symbol}`} role="option" aria-selected={i === cursor}>
                  <button
                    type="button"
                    className={i === cursor ? 'is-active' : ''}
                    onMouseEnter={() => setCursor(i)}
                    onClick={() => choose(o)}
                  >
                    {o.type === 'stock' ? (
                      <>
                        <strong>{o.stock.symbol}</strong>
                        <span>{o.stock.name || (o.stock.inWatchlist ? 'In your watchlist' : 'NSE')}</span>
                      </>
                    ) : (
                      <>
                        <strong>+ Add {o.symbol}</strong>
                        <span>to your watchlist</span>
                      </>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {note && <div className="topnav__note" role="status">{note}</div>}
        </div>

        <div className="topnav__account" ref={menuRef}>
          <button type="button" className="topnav__avatar" onClick={() => setMenuOpen((v) => !v)} aria-haspopup="menu" aria-expanded={menuOpen} title={email || undefined}>
            {initials}
          </button>
          {menuOpen && (
            <div className="topnav__menu" role="menu">
              {email && <div className="topnav__email">{email}</div>}
              <button type="button" role="menuitem" onClick={onLogout}>Log out</button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
