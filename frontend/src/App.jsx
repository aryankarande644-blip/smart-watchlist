// src/App.jsx
import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { api } from './api';
import { WatchlistRow } from './WatchlistRow';
import { AddSymbolForm } from './AddSymbolForm';
import { AuthPage } from './AuthPage';
import { TickerStrip } from './TickerStrip';
import { MarketRadar } from './MarketRadar';
import { TopNav } from './TopNav';
import { initialsFor } from './format';

// Configurable via VITE_POLL_INTERVAL_MS (ms); default 20s. Env-driven so
// the interval can be tuned without a code change.
const POLL_INTERVAL_MS = Number(import.meta.env.VITE_POLL_INTERVAL_MS) || 20000;

export function App() {
  // authed: null = checking (first load), true = signed in, false = the
  // server rejected our session (or we logged out) -> show the auth page.
  const [authed, setAuthed] = useState(null);
  const [items, setItems] = useState(null); // null = not loaded yet
  const [connectionError, setConnectionError] = useState(false);
  const [busySymbol, setBusySymbol] = useState(null);
  const [activeView, setActiveView] = useState('watchlist'); // 'watchlist' | 'radar'
  const [userEmail, setUserEmail] = useState(null);
  const [radarStocks, setRadarStocks] = useState([]);
  const [pendingSymbol, setPendingSymbol] = useState(null);
  const pollTimer = useRef(null);

  // Search suggestions: everything the radar knows about, plus watchlist
  // symbols (so search works before the radar has ever been opened).
  const searchStocks = useMemo(() => {
    const bySymbol = new Map(radarStocks.map((s) => [s.symbol, s]));
    for (const it of items || []) {
      if (!bySymbol.has(it.symbol)) bySymbol.set(it.symbol, { symbol: it.symbol, name: null, inWatchlist: true });
    }
    return [...bySymbol.values()];
  }, [radarStocks, items]);

  const moving = (items || []).filter((i) => i.diff?.isMeaningful).length;
  const clearPendingSymbol = useCallback(() => setPendingSymbol(null), []);

  // Search needs the radar's stock list even if Market Radar hasn't been
  // opened yet: load it once, on first focus of the search box.
  const loadSearchStocks = useCallback(() => {
    if (radarStocks.length) return;
    api.getRadarMap('live').then((r) => setRadarStocks(r.stocks)).catch(() => {});
  }, [radarStocks.length]);

  function handlePickStock(symbol) {
    setActiveView('radar');
    setPendingSymbol(symbol);
  }

  const refresh = useCallback(async () => {
    try {
      const data = await api.getWatchlist();
      setItems(data.items);
      if (data.user?.email) setUserEmail(data.user.email);
      setConnectionError(false);
      setAuthed(true);
    } catch (err) {
      // A rejected session (401) flips us to the auth page; anything else
      // is a connectivity problem, distinct from a stale DATA badge.
      if (err.status === 401) {
        setItems(null);
        setUserEmail(null);
        setAuthed(false);
        return;
      }
      setConnectionError(true);
    }
  }, []);

  useEffect(() => {
    refresh();

    function schedule() {
      pollTimer.current = setInterval(refresh, POLL_INTERVAL_MS);
    }
    function clear() {
      if (pollTimer.current) clearInterval(pollTimer.current);
    }

    // Only poll while signed in — there's nothing to fetch on the auth page.
    if (authed !== true) {
      clear();
      return () => clear();
    }
    // Pause polling when the tab is backgrounded — don't burn API quota
    // or battery for a tab nobody is looking at.
    function handleVisibility() {
      if (document.hidden) {
        clear();
      } else {
        refresh();
        schedule();
      }
    }

    schedule();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      clear();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [refresh, authed]);

  async function handleAuthenticated(email) {
    if (email) setUserEmail(email);
    setActiveView('watchlist'); // fresh login always starts on the Watchlist view
    await refresh();
  }

  async function handleLogout() {
    try {
      await api.logout(); // clears the cookie server-side too (session revoked)
    } finally {
      setItems(null);
      setUserEmail(null);
      setConnectionError(false);
      setAuthed(false);
    }
  }

  async function handleAdd(symbol) {
    await api.addSymbol(symbol);
    await refresh();
  }

  async function handleRemove(symbol) {
    setBusySymbol(symbol);
    try {
      await api.removeSymbol(symbol);
      await refresh();
    } finally {
      setBusySymbol(null);
    }
  }

  async function handleAck(symbol) {
    const item = items.find((i) => i.symbol === symbol);
    if (!item) return;
    setBusySymbol(symbol);
    try {
      await api.ackSymbol(symbol, item.snapshotToken);
      await refresh();
    } finally {
      setBusySymbol(null);
    }
  }

  if (authed === false) {
    return (
      <div className="app app--auth">
        <TickerStrip variant="dark" />
        <AuthPage onAuthenticated={handleAuthenticated} />
      </div>
    );
  }

  // The authenticated shell (side nav, masthead, avatar, log out, and content
  // view) is rendered ONLY when we've confirmed the session. authed===null
  // means the /watchlist probe is still in flight -> the neutral full-page
  // loader below, so no part of the app frame — not just the inner list —
  // can flash before auth status is known.
  if (authed === null) {
    return (
      <div className="app app--auth">
        <TickerStrip variant="dark" />
        <div className="state state--loading state--auth-gate">
          {connectionError ? (
            <>
              <p>Can&apos;t reach the server.</p>
              <button type="button" className="auth__link" onClick={() => { setConnectionError(false); refresh(); }}>
                Retry
              </button>
            </>
          ) : (
            <p>Checking authentication&hellip;</p>
          )}
        </div>
      </div>
    );
  }

  // Only reachable when authed === true — the entire authenticated shell.
  const initials = initialsFor(userEmail);

  return (
    <div className="app app--shell">
      <TickerStrip />
      <TopNav
        activeView={activeView}
        onNavigate={setActiveView}
        stocks={searchStocks}
        onPickStock={handlePickStock}
        onSearchFocus={loadSearchStocks}
        onAddSymbol={handleAdd}
        initials={initials}
        email={userEmail}
        onLogout={handleLogout}
      />

      {connectionError && (
        <div className="banner banner--error">Can't reach the server. Retrying…</div>
      )}

      <main className="page">
        {activeView === 'watchlist' ? (
          <div className="wl-page">
            <header className="page-head">
              <div className="page-head__title">
                <h1>Watchlist</h1>
                <p>Your stocks, and what changed since you last looked.</p>
              </div>
              <div className="page-head__actions">
                <AddSymbolForm onAdd={handleAdd} />
              </div>
            </header>

            <section className="mr-card wl-card">
              <header className="wl-card__head">
                <div>
                  <h2>Tracked stocks</h2>
                  <p>
                    {items === null
                      ? 'Loading…'
                      : `${items.length} ${items.length === 1 ? 'stock' : 'stocks'}${moving ? ` · ${moving} moving meaningfully` : ''}`}
                  </p>
                </div>
                <button type="button" className="mr-link" onClick={() => setActiveView('radar')}>
                  See them on Market Radar →
                </button>
              </header>

              {items === null && <div className="state state--loading">Loading your watchlist…</div>}

              {items !== null && items.length === 0 && (
                <div className="state state--empty">
                  <p>Nothing here yet.</p>
                  <p className="state__hint">
                    Add a stock above, or open Market Radar to find what&apos;s moving.
                  </p>
                </div>
              )}

              {items !== null && items.length > 0 && (
                <div className="wl-scroll">
                  <table className="wl-table">
                    <thead>
                      <tr>
                        <th>Stock</th>
                        <th>Price</th>
                        <th>Change</th>
                        <th>Volume vs Avg</th>
                        <th>Signal</th>
                        <th>Last 7 Days</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item, i) => (
                        <WatchlistRow
                          key={item.symbol}
                          item={item}
                          featured={i === 0 && item.diff?.isMeaningful}
                          onAck={handleAck}
                          onRemove={handleRemove}
                          busy={busySymbol === item.symbol}
                        />
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        ) : (
          <MarketRadar
            onAdd={handleAdd}
            selectSymbol={pendingSymbol}
            onSelectHandled={clearPendingSymbol}
            onStocks={setRadarStocks}
          />
        )}

        <p className="page-disclaimer">
          Data for demo purposes, may be delayed — not for financial decisions.
        </p>
      </main>
    </div>
  );
}
