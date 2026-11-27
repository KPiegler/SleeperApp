import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import { LeagueDataProvider, useLeagueData } from './context/LeagueDataContext';
import { Nav } from './components/Nav';
import { LoadingState, ErrorState } from './components/LoadingError';
import { Standings } from './pages/Standings';
import { Participants } from './pages/Participants';
import { TopPlayers } from './pages/TopPlayers';
import { TeamPage } from './pages/TeamPage';
import { Schedule } from './pages/Schedule';
import { Watchparty } from './pages/Watchparty';
import { FunFacts } from './pages/FunFacts';
import { PlayerHistory } from './pages/PlayerHistory';
import { Draft } from './pages/Draft';
import { Awards } from './pages/Awards';
import { LeagueSearch } from './pages/LeagueSearch';

// Show-Ansicht (inkl. Animations-Bibliothek) nur laden, wenn sie geöffnet wird.
const LiveShowPage = lazy(() => import('./pages/LiveShowPage').then((module) => ({ default: module.LiveShowPage })));
const ShowPreview = lazy(() => import('./live/show/ShowPreview').then((module) => ({ default: module.ShowPreview })));
const WatchpartySettings = lazy(() =>
  import('./pages/WatchpartySettings').then((module) => ({ default: module.WatchpartySettings })),
);

function AppShell() {
  const { loading, error, reload, selectedLeagueId } = useLeagueData();
  const location = useLocation();

  // /start erzwingt die Liga-Auswahl als alleinigen Einstiegspunkt, ohne Nav zum Ausweichen.
  const forceLeaguePick = !selectedLeagueId || location.pathname === '/start';

  if (forceLeaguePick) {
    return (
      <div className="app">
        <main className="main">
          <LeagueSearch />
        </main>
      </div>
    );
  }

  const isWide = location.pathname === '/live-ticker';

  return (
    <div className="app">
      <Nav />
      <main className={`main${isWide ? ' main-wide' : ''}`}>
        {loading && <LoadingState />}
        {!loading && error && <ErrorState message={error} onRetry={reload} />}
        {!loading && !error && (
          <Routes>
            <Route path="/" element={<Standings />} />
            <Route path="/spielplan" element={<Schedule />} />
            <Route path="/live-ticker" element={<Watchparty />} />
            <Route
              path="/live-show"
              element={
                <Suspense fallback={<LoadingState label="Lade Live-Show…" />}>
                  <LiveShowPage />
                </Suspense>
              }
            />
            <Route
              path="/live-show/preview"
              element={
                <Suspense fallback={<LoadingState label="Lade Vorschau…" />}>
                  <ShowPreview />
                </Suspense>
              }
            />
            <Route
              path="/live-show/einstellungen"
              element={
                <Suspense fallback={<LoadingState label="Lade Einstellungen…" />}>
                  <WatchpartySettings />
                </Suspense>
              }
            />
            <Route path="/teilnehmer" element={<Participants />} />
            <Route path="/top-spieler" element={<TopPlayers />} />
            <Route path="/fun-facts" element={<FunFacts />} />
            <Route path="/spieler-historie" element={<PlayerHistory />} />
            <Route path="/draft" element={<Draft />} />
            <Route path="/awards" element={<Awards />} />
            <Route path="/liga-suche" element={<LeagueSearch />} />
            <Route path="/team/:rosterId" element={<TeamPage />} />
          </Routes>
        )}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <LeagueDataProvider>
        <AppShell />
      </LeagueDataProvider>
    </BrowserRouter>
  );
}
