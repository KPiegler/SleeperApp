import type { LiveEvent } from '../events/types';
import { espnHeadshotUrl } from '../../lib/espnMedia';
import { projectionPace } from '../model/projectionPace';
import type { ShowPlayersMap } from './inserts/insertContent';
import type {
  OwnerMedia,
  PlayerGameStatus,
  ShowGame,
  ShowGameSituation,
  ShowLeverage,
  ShowMatchup,
  ShowModel,
  ShowPlayer,
  ShowSide,
  ShowStandingRow,
} from './model';

/**
 * Realistischer Vorschau-Spieltag (Woche 14, So. 21:42): 10 Teams, 5 Matchups mit allen Zuständen
 * (eng & live, Blowout, beendet, fast alles noch vor Kickoff), Red Zone, Leverage, Tabelle rund um die
 * Playoff-Linie und je ein Event jedes Typs. Deterministisch, damit Screenshots vergleichbar bleiben.
 */

const MOCK_NOW = Date.UTC(2026, 11, 13, 20, 42);

interface PoolPlayer {
  first: string;
  last: string;
  position: 'QB' | 'RB' | 'WR' | 'TE' | 'K' | 'DEF';
  team: string;
  espnId: string | null;
}

function pool(position: PoolPlayer['position'], rows: Array<[string, string, string, string | null]>): PoolPlayer[] {
  return rows.map(([first, last, team, espnId]) => ({ first, last, team, espnId, position }));
}

const QBS = pool('QB', [
  ['Patrick', 'Mahomes', 'KC', '3139477'],
  ['Josh', 'Allen', 'BUF', '3918298'],
  ['Jalen', 'Hurts', 'PHI', '4040715'],
  ['Lamar', 'Jackson', 'BAL', '3916387'],
  ['Joe', 'Burrow', 'CIN', '3915511'],
  ['Jayden', 'Daniels', 'WAS', '4426348'],
  ['C.J.', 'Stroud', 'HOU', '4432577'],
  ['Jared', 'Goff', 'DET', '3046779'],
  ['Brock', 'Purdy', 'SF', '4361741'],
  ['Jordan', 'Love', 'GB', '4036378'],
]);

const RBS = pool('RB', [
  ['Christian', 'McCaffrey', 'SF', '3117251'],
  ['Saquon', 'Barkley', 'PHI', '3929630'],
  ['Bijan', 'Robinson', 'ATL', '4430807'],
  ['Jahmyr', 'Gibbs', 'DET', '4429795'],
  ['Derrick', 'Henry', 'BAL', '3043078'],
  ['Breece', 'Hall', 'NYJ', '4427366'],
  ["De'Von", 'Achane', 'MIA', '4429160'],
  ['Kyren', 'Williams', 'LAR', '4430737'],
  ['Jonathan', 'Taylor', 'IND', '4242335'],
  ['James', 'Cook', 'BUF', '4379399'],
  ['Josh', 'Jacobs', 'GB', '4047365'],
  ['Kenneth', 'Walker III', 'SEA', '4567048'],
  ['Joe', 'Mixon', 'HOU', '3116385'],
  ['James', 'Conner', 'ARI', '3045147'],
  ['Isiah', 'Pacheco', 'KC', '4361529'],
  ['David', 'Montgomery', 'DET', '4035538'],
  ['Alvin', 'Kamara', 'NO', '3054850'],
  ['Bucky', 'Irving', 'TB', '4596448'],
  ['Aaron', 'Jones', 'MIN', '3042519'],
  ["D'Andre", 'Swift', 'CHI', '4259545'],
  ['Chase', 'Brown', 'CIN', '4362238'],
  ['Chuba', 'Hubbard', 'CAR', '4241416'],
  ['Tony', 'Pollard', 'TEN', '3916148'],
  ['Travis', 'Etienne Jr.', 'JAX', '4239996'],
  ['J.K.', 'Dobbins', 'LAC', '4241985'],
]);

const WRS = pool('WR', [
  ['Justin', 'Jefferson', 'MIN', '4262921'],
  ["Ja'Marr", 'Chase', 'CIN', '4362628'],
  ['CeeDee', 'Lamb', 'DAL', '4241389'],
  ['Tyreek', 'Hill', 'MIA', '3116406'],
  ['Puka', 'Nacua', 'LAR', '4426515'],
  ['Amon-Ra', 'St. Brown', 'DET', '4374302'],
  ['A.J.', 'Brown', 'PHI', '4047646'],
  ['Garrett', 'Wilson', 'NYJ', '4569618'],
  ['Nico', 'Collins', 'HOU', '4258173'],
  ['Davante', 'Adams', 'LAR', '16800'],
  ['Drake', 'London', 'ATL', '4426502'],
  ['Malik', 'Nabers', 'NYG', '4595348'],
  ['Marvin', 'Harrison Jr.', 'ARI', '4432708'],
  ['Chris', 'Olave', 'NO', '4361370'],
  ['DK', 'Metcalf', 'PIT', '4047650'],
  ['Mike', 'Evans', 'TB', '16737'],
  ['Terry', 'McLaurin', 'WAS', '3121422'],
  ['DeVonta', 'Smith', 'PHI', '4241478'],
  ['Jaylen', 'Waddle', 'MIA', '4372016'],
  ['Tee', 'Higgins', 'CIN', '4239993'],
  ['Zay', 'Flowers', 'BAL', '4429615'],
  ['Rashee', 'Rice', 'KC', '4428331'],
  ['Jordan', 'Addison', 'MIN', '4429205'],
  ['Cooper', 'Kupp', 'SEA', '2977187'],
  ['Deebo', 'Samuel', 'WAS', '3126486'],
  ['Brian', 'Thomas Jr.', 'JAX', '4432773'],
  ['Ladd', 'McConkey', 'LAC', '4612826'],
  ['Jaxon', 'Smith-Njigba', 'SEA', '4430878'],
  ['Stefon', 'Diggs', 'NE', '2976212'],
  ['George', 'Pickens', 'DAL', '4426354'],
  ['Xavier', 'Worthy', 'KC', '4683062'],
  ['Courtland', 'Sutton', 'DEN', '3128429'],
  ['Jerry', 'Jeudy', 'CLE', '4241463'],
  ['Rome', 'Odunze', 'CHI', '4431299'],
  ['Keon', 'Coleman', 'BUF', '4635008'],
]);

const TES = pool('TE', [
  ['Travis', 'Kelce', 'KC', '15847'],
  ['Sam', 'LaPorta', 'DET', '4430027'],
  ['George', 'Kittle', 'SF', '3040151'],
  ['Mark', 'Andrews', 'BAL', '3116365'],
  ['Trey', 'McBride', 'ARI', '4361307'],
  ['Brock', 'Bowers', 'LV', '4432665'],
  ['Dalton', 'Kincaid', 'BUF', '4385690'],
  ['Dallas', 'Goedert', 'PHI', '3121023'],
  ['David', 'Njoku', 'CLE', '3123076'],
  ['T.J.', 'Hockenson', 'MIN', '4036133'],
]);

const KS = pool('K', [
  ['Harrison', 'Butker', 'KC', null],
  ['Tyler', 'Bass', 'BUF', null],
  ['Jake', 'Elliott', 'PHI', null],
  ['Evan', 'McPherson', 'CIN', null],
  ['Chris', 'Boswell', 'PIT', null],
  ['Brandon', 'Aubrey', 'DAL', null],
  ["Ka'imi", 'Fairbairn', 'HOU', null],
  ['Jake', 'Bates', 'DET', null],
  ['Cameron', 'Dicker', 'LAC', null],
  ['Wil', 'Lutz', 'DEN', null],
]);

const DEFS = pool('DEF', [
  ['Baltimore', 'Ravens', 'BAL', null],
  ['Pittsburgh', 'Steelers', 'PIT', null],
  ['Denver', 'Broncos', 'DEN', null],
  ['Minnesota', 'Vikings', 'MIN', null],
  ['Houston', 'Texans', 'HOU', null],
  ['Cleveland', 'Browns', 'CLE', null],
  ['San Francisco', '49ers', 'SF', null],
  ['Dallas', 'Cowboys', 'DAL', null],
  ['New York', 'Jets', 'NYJ', null],
  ['Buffalo', 'Bills', 'BUF', null],
]);

/** Trikotnummern (Saison 2025/26), damit Zeilen und Chips wie im echten Spieltag aussehen. Defense hat keine. */
const JERSEY_NUMBERS: Record<string, number> = {
  'Patrick Mahomes': 15, 'Josh Allen': 17, 'Jalen Hurts': 1, 'Lamar Jackson': 8, 'Joe Burrow': 9,
  'Jayden Daniels': 5, 'C.J. Stroud': 7, 'Jared Goff': 16, 'Brock Purdy': 13, 'Jordan Love': 10,
  'Christian McCaffrey': 23, 'Saquon Barkley': 26, 'Bijan Robinson': 7, 'Jahmyr Gibbs': 26, 'Derrick Henry': 22,
  'Breece Hall': 20, "De'Von Achane": 28, 'Kyren Williams': 23, 'Jonathan Taylor': 28, 'James Cook': 4,
  'Josh Jacobs': 8, 'Kenneth Walker III': 9, 'Joe Mixon': 28, 'James Conner': 6, 'Isiah Pacheco': 10,
  'David Montgomery': 5, 'Alvin Kamara': 41, 'Bucky Irving': 7, 'Aaron Jones': 33, "D'Andre Swift": 4,
  'Chase Brown': 30, 'Chuba Hubbard': 30, 'Tony Pollard': 20, 'Travis Etienne Jr.': 1, 'J.K. Dobbins': 27,
  'Justin Jefferson': 18, "Ja'Marr Chase": 1, 'CeeDee Lamb': 88, 'Tyreek Hill': 10, 'Puka Nacua': 12,
  'Amon-Ra St. Brown': 14, 'A.J. Brown': 11, 'Garrett Wilson': 5, 'Nico Collins': 12, 'Davante Adams': 17,
  'Drake London': 5, 'Malik Nabers': 1, 'Marvin Harrison Jr.': 18, 'Chris Olave': 12, 'DK Metcalf': 4,
  'Mike Evans': 13, 'Terry McLaurin': 17, 'DeVonta Smith': 6, 'Jaylen Waddle': 17, 'Tee Higgins': 5,
  'Zay Flowers': 4, 'Rashee Rice': 4, 'Jordan Addison': 3, 'Cooper Kupp': 10, 'Deebo Samuel': 1,
  'Brian Thomas Jr.': 7, 'Ladd McConkey': 15, 'Jaxon Smith-Njigba': 11, 'Stefon Diggs': 8, 'George Pickens': 14,
  'Xavier Worthy': 1, 'Courtland Sutton': 14, 'Jerry Jeudy': 3, 'Rome Odunze': 15, 'Keon Coleman': 0,
  'Travis Kelce': 87, 'Sam LaPorta': 87, 'George Kittle': 85, 'Mark Andrews': 89, 'Trey McBride': 85,
  'Brock Bowers': 89, 'Dalton Kincaid': 86, 'Dallas Goedert': 88, 'David Njoku': 85, 'T.J. Hockenson': 87,
  'Harrison Butker': 7, 'Tyler Bass': 2, 'Jake Elliott': 4, 'Evan McPherson': 2, 'Chris Boswell': 9,
  'Brandon Aubrey': 17, "Ka'imi Fairbairn": 7, 'Jake Bates': 39, 'Cameron Dicker': 11, 'Wil Lutz': 3,
};

interface MockTeam {
  rosterId: number;
  teamName: string;
  ownerName: string;
  record: string;
}

const TEAMS: MockTeam[] = [
  { rosterId: 1, teamName: 'Knights of Kassel', ownerName: 'Julian', record: '9-4' },
  { rosterId: 2, teamName: 'Bratwurst Bombers', ownerName: 'Lisa', record: '8-5' },
  { rosterId: 3, teamName: 'Isar Ironmen', ownerName: 'Tobi', record: '7-6' },
  { rosterId: 4, teamName: 'Schwarzwald Stallions', ownerName: 'Mareike', record: '7-6' },
  { rosterId: 5, teamName: 'Hafenkräne Hamburg', ownerName: 'Kevin', record: '10-3' },
  { rosterId: 6, teamName: 'Rheinland Raiders', ownerName: 'Sophie', record: '6-7' },
  { rosterId: 7, teamName: 'Brezel Blitz', ownerName: 'Basti', record: '6-7' },
  { rosterId: 8, teamName: 'Elbflorenz Eagles', ownerName: 'Jana', record: '5-8' },
  { rosterId: 9, teamName: 'Ruhrpott Rhinos', ownerName: 'Felix', record: '4-9' },
  { rosterId: 10, teamName: 'Alpen Avalanche', ownerName: 'Nina', record: '3-10' },
];

type GameSeed = [away: string, home: string, state: ShowGame['state'], label: string, awayScore: number, homeScore: number, broadcast: string];

const GAME_SEEDS: GameSeed[] = [
  ['KC', 'BUF', 'in', 'Q3 4:12', 21, 17, 'CBS'],
  ['DAL', 'PHI', 'in', 'Q2 1:48', 10, 14, 'FOX'],
  ['GB', 'DET', 'post', 'Final', 24, 31, 'FOX'],
  ['SEA', 'SF', 'pre', 'So 22:25', 0, 0, 'FOX'],
  ['PIT', 'CIN', 'in', 'Q4 6:30', 20, 27, 'CBS'],
  ['NYJ', 'MIA', 'post', 'Final', 13, 30, 'CBS'],
  ['CHI', 'MIN', 'in', 'Q3 11:02', 7, 13, 'FOX'],
  ['ARI', 'LAR', 'pre', 'So 22:25', 0, 0, 'CBS'],
  ['CLE', 'BAL', 'in', 'Q1 2:15', 0, 3, 'CBS'],
  ['JAX', 'HOU', 'post', 'Final', 16, 23, 'CBS'],
  ['TB', 'ATL', 'in', 'Q4 2:01', 24, 24, 'FOX'],
  ['DEN', 'LAC', 'pre', 'Mo 02:20', 0, 0, 'NBC'],
  ['CAR', 'NO', 'post', 'Final', 20, 17, 'FOX'],
  ['NYG', 'WAS', 'in', 'Q2 7:40', 3, 10, 'FOX'],
  ['LV', 'NE', 'pre', 'So 22:05', 0, 0, 'CBS'],
  ['TEN', 'IND', 'post', 'Final', 17, 26, 'CBS'],
];

const RED_ZONE: Record<string, string> = {
  KC: '1st & Goal at BUF 4',
  BAL: '2nd & 6 at CLE 14',
};
/** Mock-Situation je Team mit Ball: [yardsToEndzone, down, distance, goalToGo]. */
const MOCK_SITUATION: Record<string, readonly [number, number, number, boolean]> = {
  KC: [4, 1, 4, true],
  BAL: [14, 2, 6, false],
};
const POSSESSION: Record<string, string> = { 'KC-BUF': 'KC', 'DAL-PHI': 'PHI', 'PIT-CIN': 'PIT', 'CHI-MIN': 'MIN', 'CLE-BAL': 'BAL', 'TB-ATL': 'TB', 'NYG-WAS': 'NYG' };

/** Mulberry32: kleiner, deterministischer Zufall für die Mock-Werte. */
function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

const PROJECTION_BY_POSITION: Record<PoolPlayer['position'], number> = { QB: 21, RB: 14, WR: 14, TE: 10, K: 8, DEF: 7 };

function playerId(player: PoolPlayer): string {
  return player.espnId ?? `${player.position.toLowerCase()}-${player.team.toLowerCase()}`;
}

function shortName(player: PoolPlayer): string {
  if (player.position === 'DEF') return `${player.team} D/ST`;
  return `${player.first.charAt(0)}. ${player.last}`;
}

function fullName(player: PoolPlayer): string {
  return player.position === 'DEF' ? `${player.first} ${player.last}` : `${player.first} ${player.last}`;
}

function statLineFor(position: PoolPlayer['position'], points: number, random: () => number): string | null {
  if (points <= 0) return null;
  const touchdowns = Math.floor(points / 9);
  switch (position) {
    case 'QB':
      return `${14 + Math.floor(random() * 12)}/${24 + Math.floor(random() * 10)} · ${Math.round(points * 11)} Yds · ${Math.max(1, touchdowns)} TD`;
    case 'RB':
      return `${8 + Math.floor(random() * 12)} Car · ${Math.round(points * 5)} Yds${touchdowns ? ` · ${touchdowns} TD` : ''}`;
    case 'WR':
    case 'TE':
      return `${2 + Math.floor(points / 4)} Rec · ${Math.round(points * 6)} Yds${touchdowns ? ` · ${touchdowns} TD` : ''}`;
    case 'K':
      return `${Math.floor(points / 4)}/${Math.floor(points / 4) + 1} FG · ${Math.floor(random() * 3) + 1} XP`;
    case 'DEF':
      return `${Math.floor(random() * 4)} Sacks · ${Math.floor(random() * 2)} INT`;
  }
}

function mockSituation(state: ShowGame['state'], possession: string | null): ShowGameSituation {
  const [yardsToEndzone, down, distance, goalToGo] = (possession && MOCK_SITUATION[possession]) || [55, 1, 10, false];
  return {
    phase: state === 'in' ? 'play' : state,
    period: state === 'in' ? 3 : null,
    clockSeconds: state === 'in' ? 252 : null,
    possession,
    yardsToEndzone: possession ? yardsToEndzone : null,
    down: possession ? down : null,
    distance: possession ? distance : null,
    goalToGo: possession ? goalToGo : false,
    offenseScoreDiff: possession ? 0 : null,
  };
}

function buildGames(): ShowGame[] {
  return GAME_SEEDS.map(([away, home, state, label, awayScore, homeScore, broadcast], index) => {
    const possession = state === 'in' ? POSSESSION[`${away}-${home}`] ?? null : null;
    const redZone = possession != null && RED_ZONE[possession] != null;
    return {
      eventId: `40177${index}`,
      away: { abbr: away, score: awayScore },
      home: { abbr: home, score: homeScore },
      state,
      label,
      kickoff: null,
      possession,
      redZone,
      downDistance: redZone && possession ? RED_ZONE[possession] : null,
      broadcast,
      leagueStarters: 0,
      situation: mockSituation(state, possession),
    };
  });
}

type MatchupScenario = 'close' | 'live' | 'final' | 'blowout' | 'early';

const SCENARIOS: MatchupScenario[] = ['close', 'live', 'final', 'blowout', 'early'];

function gameFor(team: string, games: ShowGame[]): ShowGame | undefined {
  return games.find((game) => game.home.abbr === team || game.away.abbr === team);
}

function statusFor(scenario: MatchupScenario, game: ShowGame | undefined, random: () => number): PlayerGameStatus {
  if (scenario === 'final') return 'done';
  if (scenario === 'early') return random() < 0.75 ? 'pre' : game?.state === 'post' ? 'done' : 'live';
  if (!game) return 'bye';
  return game.state === 'pre' ? 'pre' : game.state === 'in' ? 'live' : 'done';
}

/** Wie buildShowModel: Offense mit Ball bzw. Defense ohne Ball steht auf dem Feld. */
function mockOnField(player: PoolPlayer, status: PlayerGameStatus, game: ShowGame | undefined): boolean | null {
  if (status !== 'live' || !game?.possession) return null;
  const hasBall = game.possession === player.team;
  return player.position === 'DEF' ? !hasBall : hasBall;
}

function buildStarter(
  player: PoolPlayer,
  scenario: MatchupScenario,
  games: ShowGame[],
  random: () => number,
  boost: number,
): ShowPlayer {
  const game = gameFor(player.team, games);
  const status = statusFor(scenario, game, random);
  const projection = Math.round((PROJECTION_BY_POSITION[player.position] * (0.8 + random() * 0.5)) * 10) / 10;
  const fullGamePoints = projection * (0.35 + random() * 1.2) * boost;
  const progress = status === 'done' ? 1 : status === 'live' ? 0.35 + random() * 0.5 : 0;
  const points = Math.round(fullGamePoints * progress * 100) / 100;
  const gameClock =
    status === 'live' ? game?.label ?? 'Q2 8:00' : status === 'done' ? 'Final' : status === 'pre' ? game?.state === 'pre' ? game.label : 'So 22:25' : 'Bye';
  if (game && status !== 'bye') game.leagueStarters += 1;
  return {
    playerId: playerId(player),
    name: fullName(player),
    shortName: shortName(player),
    position: player.position,
    nflTeam: player.team,
    points,
    projection,
    status,
    redZone: status === 'live' ? RED_ZONE[player.team] ?? null : null,
    statLine: statLineFor(player.position, points, random),
    gameClock,
    headshotUrl: espnHeadshotUrl(player.espnId),
    headshotFallbackUrl: null,
    onField: mockOnField(player, status, game),
    justScored: false,
    pace: projectionPace({ points, projection, elapsed: status === 'bye' ? null : progress || null }),
    number: JERSEY_NUMBERS[fullName(player)] ?? null,
  };
}

function rosterFor(teamIndex: number): PoolPlayer[] {
  const flexPool = [...RBS.slice(20, 25), ...WRS.slice(30, 35)];
  return [
    QBS[teamIndex],
    RBS[teamIndex * 2],
    RBS[teamIndex * 2 + 1],
    WRS[teamIndex * 3],
    WRS[teamIndex * 3 + 1],
    WRS[teamIndex * 3 + 2],
    TES[teamIndex],
    flexPool[teamIndex],
    KS[teamIndex],
    DEFS[teamIndex],
  ];
}

function remainingProjection(side: ShowSide): number {
  return side.starters.reduce((sum, player) => {
    if (player.status === 'done' || player.projection == null) return sum;
    const share = player.status === 'pre' ? 1 : 0.4;
    return sum + player.projection * share;
  }, 0);
}

/** Grobe Siegchance aus Punkten plus Restprojektion, reicht für glaubwürdige Mock-Werte. */
function winProbability(side: ShowSide, opponent: ShowSide, finished: boolean): number {
  if (finished) return side.points >= opponent.points ? 1 : 0;
  const remainingSide = remainingProjection(side);
  const remainingOpponent = remainingProjection(opponent);
  const expectedDiff = side.points + remainingSide - (opponent.points + remainingOpponent);
  const spread = 8 + 0.35 * (remainingSide + remainingOpponent);
  return 1 / (1 + Math.exp(-expectedDiff / spread));
}

function buildSide(team: MockTeam, starters: ShowPlayer[]): ShowSide {
  const points = Math.round(starters.reduce((sum, player) => sum + player.points, 0) * 100) / 100;
  const projected =
    Math.round(
      starters.reduce((sum, player) => {
        if (player.status === 'done') return sum + player.points;
        const projection = player.projection ?? 0;
        return sum + Math.max(player.points, projection);
      }, 0) * 10,
    ) / 10;
  return {
    rosterId: team.rosterId,
    teamName: team.teamName,
    ownerName: team.ownerName,
    avatarUrl: null,
    ownerPhotoUrl: null,
    points,
    projected,
    winProbability: null,
    playersLeft: {
      pre: starters.filter((player) => player.status === 'pre').length,
      live: starters.filter((player) => player.status === 'live').length,
      done: starters.filter((player) => player.status === 'done' || player.status === 'bye').length,
    },
    starters,
    record: team.record,
    liveSeed: null,
  };
}

const SCENARIO_BOOST: Record<MatchupScenario, [number, number]> = {
  close: [1.05, 1.02],
  live: [1.15, 0.9],
  final: [1.35, 0.95],
  blowout: [1.45, 0.65],
  early: [1, 1],
};

function buildLeverage(matchup: ShowMatchup): ShowLeverage | null {
  const [first, second] = matchup.sides;
  if (!second || matchup.finished) return null;
  const trailing = first.points < second.points ? first : second;
  const candidate = trailing.starters
    .filter((player) => player.status !== 'done' && player.projection != null)
    .sort((left, right) => (right.projection ?? 0) - (left.projection ?? 0))[0];
  if (!candidate) return null;
  const base = trailing.winProbability ?? 0.5;
  return {
    playerId: candidate.playerId,
    name: candidate.name,
    rosterId: trailing.rosterId,
    highPct: Math.min(0.95, base + 0.28),
    lowPct: Math.max(0.03, base - 0.22),
    threshold: Math.round((candidate.projection ?? 10) + 2),
  };
}

function buildMatchups(games: ShowGame[]): ShowMatchup[] {
  return SCENARIOS.map((scenario, matchupIndex) => {
    const random = createRandom(1400 + matchupIndex * 97);
    const [firstIndex, secondIndex] = [matchupIndex * 2, matchupIndex * 2 + 1];
    const [firstBoost, secondBoost] = SCENARIO_BOOST[scenario];
    const firstStarters = rosterFor(firstIndex).map((player) => buildStarter(player, scenario, games, random, firstBoost));
    const secondStarters = rosterFor(secondIndex).map((player) => buildStarter(player, scenario, games, random, secondBoost));

    if (scenario === 'close') {
      // Eng halten: Kelce hat gerade gepunktet und bringt die Knights knapp nach vorne.
      const kelce = firstStarters.find((player) => player.name === 'Travis Kelce');
      if (kelce) {
        kelce.justScored = true;
        kelce.status = 'live';
        kelce.gameClock = 'Q3 4:12';
        kelce.redZone = RED_ZONE.KC;
      }
      // Bombers knapp dahinter: ihre Punkte so skalieren, dass die Knights mit 2,60 führen.
      const firstTotal = firstStarters.reduce((sum, player) => sum + player.points, 0);
      const secondTotal = secondStarters.reduce((sum, player) => sum + player.points, 0);
      const factor = secondTotal > 0 ? (firstTotal - 2.6) / secondTotal : 1;
      for (const player of secondStarters) {
        player.points = Math.round(player.points * factor * 100) / 100;
        player.statLine = statLineFor(player.position as PoolPlayer['position'], player.points, random);
      }
    }

    const first = buildSide(TEAMS[firstIndex], firstStarters);
    const second = buildSide(TEAMS[secondIndex], secondStarters);
    const finished = scenario === 'final';
    first.winProbability = winProbability(first, second, finished);
    second.winProbability = 1 - first.winProbability;
    const livePlayers = first.playersLeft.live + second.playersLeft.live;
    const matchup: ShowMatchup = {
      matchupId: matchupIndex + 1,
      sides: [first, second],
      closeness: 1 - Math.abs(2 * first.winProbability - 1),
      livePlayers,
      finished,
      leverage: null,
    };
    matchup.leverage = buildLeverage(matchup);
    return matchup;
  });
}

const STANDINGS_SEED: Array<[rosterId: number, wins: number, losses: number, pointsFor: number, seedDelta: number]> = [
  [5, 11, 3, 1688.4, 0],
  [1, 10, 4, 1612.9, 1],
  [2, 8, 6, 1590.2, -1],
  [3, 8, 6, 1544.7, 0],
  [7, 7, 7, 1561.3, 2],
  [4, 7, 7, 1529.8, 1],
  [6, 6, 8, 1555.1, -2],
  [8, 6, 8, 1490.6, -1],
  [9, 4, 10, 1432.0, 0],
  [10, 3, 11, 1398.5, 0],
];

function buildStandings(matchups: ShowMatchup[]): ShowStandingRow[] {
  return STANDINGS_SEED.map(([rosterId, wins, losses, pointsFor, seedDelta], index) => {
    const team = TEAMS.find((candidate) => candidate.rosterId === rosterId)!;
    const side = matchups.flatMap((matchup) => matchup.sides).find((candidate) => candidate?.rosterId === rosterId);
    const winningNow = side?.winProbability != null ? side.winProbability >= 0.5 : null;
    if (side) side.liveSeed = index + 1;
    return {
      rosterId,
      teamName: team.teamName,
      avatarUrl: null,
      wins,
      losses,
      ties: 0,
      pointsFor,
      seed: index + 1,
      seedDelta,
      inPlayoffs: index < 6,
      winningNow,
    };
  });
}

function minutesAgo(minutes: number): number {
  return MOCK_NOW - minutes * 60_000;
}

/** Je ein Event jedes Typs, neueste zuerst; Basis für Timeline, Recap und die Insert-Buttons. */
function buildMockEvents(): LiveEvent[] {
  return [
    {
      id: 'td-kelce-q3', type: 'touchdown', priority: 100, style: 'takeover', occurredAt: minutesAgo(1),
      matchupId: 1, rosterIds: [1, 2], playerId: '15847', nflTeam: 'KC',
      headline: 'TOUCHDOWN', detail: 'Travis Kelce · 4-Yard-Catch von Mahomes',
      playText: 'P.Mahomes pass short middle to T.Kelce for 4 yards, TOUCHDOWN.', points: 8.2,
    },
    {
      id: 'lead-m1-3', type: 'leadChange', priority: 80, style: 'lowerThird', occurredAt: minutesAgo(1),
      matchupId: 1, rosterIds: [1, 2], headline: 'FÜHRUNGSWECHSEL', detail: 'Knights of Kassel übernehmen gegen die Bratwurst Bombers',
      scores: [0, 0], previousScores: [0, 0], flipCount: 3,
    },
    {
      id: 'swing-m1', type: 'winProbSwing', priority: 60, style: 'cornerBug', occurredAt: minutesAgo(2),
      matchupId: 1, rosterIds: [1, 2], headline: 'SIEGCHANCE', detail: 'Knights of Kassel: 29 % → 62 %',
      from: 0.29, to: 0.62,
    },
    {
      id: 'clinch-5', type: 'playoffRace', priority: 85, style: 'takeover', occurredAt: minutesAgo(4),
      matchupId: 3, rosterIds: [5], headline: 'PLAYOFFS GESICHERT', detail: 'Hafenkräne Hamburg sind sicher in den Playoffs',
      change: 'clinched', goal: 'playoffs', reason: 'Sieg gegen Rheinland Raiders', seed: 1,
    },
    {
      id: 'record-5', type: 'seasonRecord', priority: 85, style: 'takeover', occurredAt: minutesAgo(5),
      matchupId: 3, rosterIds: [5], headline: 'NEUER SAISONREKORD', detail: 'Hafenkräne Hamburg · höchste Punktzahl der Saison',
      record: 'teamHigh', value: 168.4, previous: 161.2,
    },
    {
      id: 'final-m3', type: 'matchupFinal', priority: 90, style: 'takeover', occurredAt: minutesAgo(6),
      matchupId: 3, rosterIds: [5, 6], headline: 'FINAL', detail: 'Hafenkräne Hamburg gewinnen gegen die Rheinland Raiders',
      scores: [0, 0], margin: 31.6, mvpPlayerId: '3915511',
    },
    {
      id: 'milestone-burrow-30', type: 'playerMilestone', priority: 55, style: 'lowerThird', occurredAt: minutesAgo(9),
      matchupId: 3, rosterIds: [5], playerId: '3915511', nflTeam: 'CIN', headline: '30 PUNKTE', detail: 'Joe Burrow knackt die 30 für Hafenkräne Hamburg',
      threshold: 30, points: 31.4,
    },
    {
      id: 'bigplay-ajbrown-41', type: 'bigPlay', priority: 35, style: 'lowerThird', occurredAt: minutesAgo(12),
      matchupId: 2, rosterIds: [3], playerId: '4047646', nflTeam: 'PHI', headline: '41-YARD-CATCH', detail: 'A.J. Brown über die Mitte, die Isar Ironmen jubeln',
      kind: 'LONG_PLAY', playText: 'J.Hurts pass deep middle to A.Brown to DAL 18 for 41 yards.', points: 6.1,
    },
    {
      id: 'ex-odunze', type: 'exPlayer', priority: 70, style: 'lowerThird', occurredAt: minutesAgo(15),
      matchupId: 5, rosterIds: [9], playerId: '4431299', nflTeam: 'CHI', headline: 'DER EX HAT GETROFFEN', detail: 'Rome Odunze, von Alpen Avalanche gedroppt, punktet jetzt für die Ruhrpott Rhinos',
      formerRosterId: 10, how: 'dropped', week: 4, points: 12.3,
    },
    {
      id: 'team100-7', type: 'teamMilestone', priority: 50, style: 'cornerBug', occurredAt: minutesAgo(18),
      matchupId: 4, rosterIds: [7], headline: 'DIE 100 SIND GEKNACKT', detail: 'Brezel Blitz knacken die 100',
      threshold: 100, points: 101.3,
    },
    {
      id: 'decided-m4', type: 'matchupDecided', priority: 75, style: 'lowerThird', occurredAt: minutesAgo(21),
      matchupId: 4, rosterIds: [7, 8], headline: 'VORENTSCHEIDUNG', detail: 'Rückstand 38,50 · realistisch möglich noch 21',
      deficit: 38.5, remainingUpside: 21,
    },
    {
      id: 'bench-9', type: 'benchShame', priority: 40, style: 'cornerBug', occurredAt: minutesAgo(26),
      matchupId: 5, rosterIds: [9], headline: 'BANK-CHECK', detail: 'Auf der Bank: 18,20 · In der Startelf: 3,10',
      benchPoints: 18.2, starterId: '3054850', starterPoints: 3.1,
    },
    {
      id: 'int-jackson', type: 'bigPlay', priority: 35, style: 'lowerThird', occurredAt: minutesAgo(31),
      matchupId: 2, rosterIds: [4], playerId: '3916387', nflTeam: 'BAL', headline: 'INTERCEPTION', detail: 'Lamar Jackson wird abgefangen',
      kind: 'INT', playText: 'L.Jackson pass deep right intended for Z.Flowers INTERCEPTED.', points: -2,
    },
    {
      id: 'playoff-in-4', type: 'playoffRace', priority: 85, style: 'lowerThird', occurredAt: minutesAgo(36),
      matchupId: 2, rosterIds: [4], headline: 'REIN IN DIE PLAYOFFS', detail: 'Schwarzwald Stallions springen auf Platz 6',
      change: 'in', seed: 6,
    },
  ];
}

export function buildMockPlayers(): ShowPlayersMap {
  const players: ShowPlayersMap = {};
  for (const player of [...QBS, ...RBS, ...WRS, ...TES, ...KS, ...DEFS]) {
    players[playerId(player)] = {
      first_name: player.first,
      last_name: player.last,
      team: player.team,
      espn_id: player.espnId,
      position: player.position,
    };
  }
  return players;
}

export function createMockShowModel(overrides: Partial<ShowModel> = {}): ShowModel {
  const games = buildGames();
  const matchups = buildMatchups(games);
  const events = buildMockEvents();
  // Führungswechsel-Scores aus den echten Mock-Punkten, damit Bauchbinde und Rail übereinstimmen.
  const [knights, bombers] = matchups[0].sides;
  for (const event of events) {
    if (event.type === 'leadChange' && bombers) {
      event.scores = [knights.points, bombers.points];
      // Vor dem Kelce-TD (8,20) lagen die Knights knapp hinten.
      event.previousScores = [knights.points - 8.2, bombers.points];
    }
    if (event.type === 'matchupFinal') {
      const [winner, loser] = matchups[2].sides;
      if (loser) event.scores = [winner.points, loser.points];
    }
  }
  return {
    leagueName: 'Knightmare League',
    leagueAvatarUrl: null,
    season: '2026',
    week: 14,
    matchups,
    games,
    standings: buildStandings(matchups),
    playoffTeams: 6,
    // Week 14 bei Playoff-Start 15 = letzter Hauptrunden-Spieltag (wie der reale 13. Dezember).
    finalRegularWeek: true,
    baseStandings: STANDINGS_SEED.map(([rosterId, wins, losses, pointsFor]) => ({ rosterId, wins, losses, ties: 0, pointsFor })),
    recentEvents: events,
    status: { source: 'sim', lastUpdated: MOCK_NOW - 8_000, stale: false, now: MOCK_NOW },
    dayFinished: false,
    ...overrides,
  };
}

export const MOCK_OWNER_MEDIA = new Map<number, OwnerMedia>();

/**
 * Platzhalter für hochgeladene Teambilder (Vorschau `?media=placeholder`): Foto-artige Fläche in Teamfarbe mit
 * Silhouette und Hinweis, damit der Opponent-View das große, randlose Bild zeigt.
 */
export function createPlaceholderOwnerMedia(accentFor: (rosterId: number) => string): Map<number, OwnerMedia> {
  return new Map(
    TEAMS.map((team) => {
      const color = accentFor(team.rosterId);
      const monogram = team.teamName.split(/\s+/).map((word) => word[0]).join('').slice(0, 2).toUpperCase();
      const stripes = Array.from({ length: 22 }, (_, index) => `<line x1='${index * 80 - 500}' y1='0' x2='${index * 80 + 100}' y2='1080'/>`).join('');
      const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1160 1080'><rect width='1160' height='1080' fill='${color}'/><rect width='1160' height='1080' fill='#070b14' fill-opacity='.35'/><g stroke='#f4f6fb' stroke-opacity='.06' stroke-width='22'>${stripes}</g><g fill='#070b14' fill-opacity='.62'><circle cx='580' cy='380' r='170'/><path d='M200 1080 C200 760 380 600 580 600 C780 600 960 760 960 1080 Z'/></g><text x='580' y='420' text-anchor='middle' font-family='Segoe UI, system-ui, sans-serif' font-weight='900' font-size='120' fill='${color}'>${monogram}</text><text x='580' y='1040' text-anchor='middle' font-family='Segoe UI, system-ui, sans-serif' font-weight='700' font-size='30' fill='#f4f6fb' fill-opacity='.8'>Platzhalter · eigenes Bild</text></svg>`;
      return [team.rosterId, { imageUrl: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`, soundUrl: null }];
    }),
  );
}

/** Gründe, wie die Regie sie liefern würde (orange Zeile auf Karten und Tiles). */
export const MOCK_REASONS: Record<number, string> = {
  1: 'Touchdown Kelce · vor 40 s',
  2: 'Big Play A.J. Brown · vor 3 min',
  4: 'Vorentscheidung · vor 6 min',
};

/**
 * Tauscht zwei Tabellenplätze samt Bilanz (für den Tabellen-Moment in der Vorschau): als hätten die
 * beiden Teams ihre Spiele dieser Woche andersherum ausgehen lassen, damit die Tabelle plausibel bleibt.
 */
export function swapSeeds(standings: ShowStandingRow[], firstSeed: number, secondSeed: number, playoffTeams = 6): ShowStandingRow[] {
  const bySeed = new Map(standings.map((row) => [row.seed, row]));
  return standings.map((row) => {
    if (row.seed !== firstSeed && row.seed !== secondSeed) return row;
    const seed = row.seed === firstSeed ? secondSeed : firstSeed;
    const other = bySeed.get(seed)!;
    return {
      ...row,
      seed,
      wins: other.wins,
      losses: other.losses,
      ties: other.ties,
      inPlayoffs: seed <= playoffTeams,
      seedDelta: row.seedDelta + (row.seed - seed),
    };
  });
}
