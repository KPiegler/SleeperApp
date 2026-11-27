import type { ShowGame } from './model';

/** Spiele mit Liga-Startern zuerst, laufende vor geplanten vor beendeten. */
const STATE_ORDER: Record<ShowGame['state'], number> = { in: 0, pre: 1, post: 2 };

function sortGamesForStrip(games: ShowGame[]): ShowGame[] {
  return games.slice().sort((left, right) => {
    const starterOrder = Number(right.leagueStarters > 0) - Number(left.leagueStarters > 0);
    return starterOrder !== 0 ? starterOrder : STATE_ORDER[left.state] - STATE_ORDER[right.state];
  });
}

function GameItem({ game }: { game: ShowGame }) {
  if (game.state === 'pre') {
    return (
      <li>
        {game.away.abbr} – {game.home.abbr} · {game.label}
      </li>
    );
  }
  const redZoneTeam = game.redZone ? game.possession : null;
  return (
    <li>
      <b>
        {game.away.abbr} {game.away.score} – {game.home.score} {game.home.abbr}
      </b>{' '}
      · {game.label}
      {redZoneTeam && <span className="ls-rz"> · Red Zone {redZoneTeam}</span>}
    </li>
  );
}

/**
 * Statische NFL-Leiste (kein Laufband). Passt nicht alles in eine Zeile, brechen die übrigen Spiele
 * in eine unsichtbare zweite Zeile um - nie ein halb abgeschnittener Eintrag.
 */
export function NflStrip({ games }: { games: ShowGame[] }) {
  return (
    <footer className="ls-nfl">
      <span className="ls-nfl-label">NFL</span>
      <ol className="ls-nfl-games">
        {sortGamesForStrip(games).map((game) => (
          <GameItem key={game.eventId} game={game} />
        ))}
      </ol>
    </footer>
  );
}
