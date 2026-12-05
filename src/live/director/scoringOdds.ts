/**
 * Wie wahrscheinlich fallen gleich Punkte? Historische Häufigkeiten aus nflverse Play-by-Play
 * 2018-2025 (REG+POST, Ausgang = fixed_drive_result), eigene Auswertung. Methode, Stichproben und
 * Vorbehalte: .scratch/smart-director/RESEARCH-scoring-likelihood.md (§-Angaben unten).
 * Reine Häufigkeiten, kein Modell: Teamstärke, Wetter, Timeouts bleiben außen vor.
 */

export type YardBucket = '1-5' | '6-10' | '11-20' | '21-35' | '36-50' | '51-75' | '76-99';

const YARD_BUCKETS: readonly (readonly [maxYardsToEndzone: number, bucket: YardBucket])[] = [
  [5, '1-5'],
  [10, '6-10'],
  [20, '11-20'],
  [35, '21-35'],
  [50, '36-50'],
  [75, '51-75'],
  [99, '76-99'],
];

type TdFg = readonly [pTouchdown: number, pFieldGoal: number];

// §1: 1st down, neutrale Uhr (Q1/Q3 oder >5 min in der Halbzeit). n = 2762-40850 je Bucket.
const DRIVE_SCORE_FIRST_DOWN: Record<YardBucket, TdFg> = {
  '1-5': [0.838, 0.099],
  '6-10': [0.675, 0.235],
  '11-20': [0.593, 0.3],
  '21-35': [0.481, 0.338],
  '36-50': [0.388, 0.264],
  '51-75': [0.276, 0.167],
  '76-99': [0.195, 0.111],
};

// §2a: [Down 1..4][Distanzgruppe 0 = 1-2, 1 = 3-5, 2 = 6-9, 3 = 10+]; null = n<150 oder unmöglich.
type DownDistanceRow = readonly [TdFg | null, TdFg | null, TdFg | null, TdFg | null];
const DRIVE_SCORE_BY_DOWN_DISTANCE: Record<YardBucket, readonly [DownDistanceRow, DownDistanceRow, DownDistanceRow, DownDistanceRow]> = {
  '1-5': [
    [[0.889, 0.055], [0.794, 0.136], null, null],
    [[0.832, 0.095], [0.685, 0.224], null, null],
    [[0.7, 0.165], [0.481, 0.412], null, null],
    [[0.44, 0.254], [0.077, 0.794], null, null],
  ],
  '6-10': [
    [null, null, [0.686, 0.226], [0.618, 0.281]],
    [[0.743, 0.191], [0.7, 0.233], [0.56, 0.337], [0.506, 0.415]],
    [[0.651, 0.248], [0.477, 0.421], [0.34, 0.556], null],
    [[0.377, 0.333], [0.072, 0.802], [0.02, 0.941], null],
  ],
  '11-20': [
    [null, null, null, [0.592, 0.3]],
    [[0.604, 0.272], [0.574, 0.3], [0.521, 0.36], [0.439, 0.443]],
    [[0.52, 0.324], [0.427, 0.424], [0.334, 0.541], [0.22, 0.654]],
    [[0.315, 0.395], [0.069, 0.799], [0.015, 0.907], [0.007, 0.895]],
  ],
  '21-35': [
    [null, null, null, [0.48, 0.338]],
    [[0.508, 0.304], [0.476, 0.34], [0.415, 0.369], [0.347, 0.433]],
    [[0.42, 0.348], [0.339, 0.405], [0.279, 0.471], [0.161, 0.592]],
    [[0.228, 0.41], [0.082, 0.595], [0.018, 0.741], [0.01, 0.729]],
  ],
  '36-50': [
    [null, null, null, [0.388, 0.264]],
    [[0.419, 0.263], [0.386, 0.255], [0.336, 0.24], [0.295, 0.26]],
    [[0.336, 0.242], [0.274, 0.192], [0.223, 0.189], [0.16, 0.241]],
    [[0.243, 0.173], [0.103, 0.114], [0.027, 0.108], [0.013, 0.093]],
  ],
  '51-75': [
    [null, [0.347, 0.194], null, [0.276, 0.166]],
    [[0.324, 0.181], [0.27, 0.159], [0.233, 0.153], [0.206, 0.119]],
    [[0.24, 0.145], [0.182, 0.114], [0.154, 0.094], [0.101, 0.064]],
    [[0.07, 0.042], [0.012, 0.005], [0.006, 0.002], [0.003, 0.001]],
  ],
  '76-99': [
    [null, null, null, [0.194, 0.112]],
    [[0.202, 0.13], [0.221, 0.107], [0.163, 0.108], [0.131, 0.074]],
    [[0.201, 0.087], [0.148, 0.089], [0.099, 0.06], [0.062, 0.034]],
    [[0.013, 0.01], [0.002, 0], [0.003, 0], [0, 0]],
  ],
};

// §2b: Goal-to-go, Index [yardsToEndzone - 1][down - 1]. 4th-Down n = 50-215.
const GOAL_TO_GO: readonly (readonly [TdFg, TdFg, TdFg, TdFg])[] = [
  [[0.907, 0.042], [0.863, 0.069], [0.744, 0.122], [0.512, 0.107]],
  [[0.858, 0.079], [0.793, 0.119], [0.628, 0.22], [0.295, 0.459]],
  [[0.851, 0.103], [0.751, 0.172], [0.491, 0.387], [0.095, 0.708]],
  [[0.783, 0.148], [0.66, 0.243], [0.481, 0.427], [0.114, 0.763]],
  [[0.754, 0.154], [0.624, 0.273], [0.424, 0.466], [0.017, 0.917]],
  [[0.74, 0.191], [0.658, 0.243], [0.377, 0.51], [0.021, 0.907]],
  [[0.699, 0.203], [0.548, 0.335], [0.326, 0.561], [0.037, 0.951]],
  [[0.67, 0.238], [0.524, 0.394], [0.325, 0.567], [0.014, 0.944]],
  [[0.644, 0.264], [0.475, 0.395], [0.289, 0.6], [0.02, 0.94]],
  [[0.618, 0.281], [0.506, 0.415], [0.296, 0.642], [0, 0.981]],
];

// §2c: 1st down, Q2 mit <=60 s Restzeit. Q2 61-300 s ≈ neutral.
const Q2_FINAL_MINUTE_FIRST_DOWN: Record<YardBucket, TdFg> = {
  '1-5': [0.726, 0.198],
  '6-10': [0.538, 0.364],
  '11-20': [0.41, 0.471],
  '21-35': [0.243, 0.559],
  '36-50': [0.138, 0.445],
  '51-75': [0.05, 0.194],
  '76-99': [0.018, 0.064],
};

// §2d: 1st down, Q4 <=300 s, nach Punktestand der Offense. Tied-Zellen innerhalb 20 yds n = 16-49.
type LateScoreState = 'trail9plus' | 'trail1to8' | 'tied' | 'lead1to8' | 'lead9plus';
const Q4_FINAL_FIVE_FIRST_DOWN: Record<YardBucket, Record<LateScoreState, TdFg>> = {
  '1-5': { trail9plus: [0.854, 0.044], trail1to8: [0.764, 0.075], tied: [0.562, 0.375], lead1to8: [0.517, 0.052], lead9plus: [0.667, 0.103] },
  '6-10': { trail9plus: [0.703, 0.09], trail1to8: [0.706, 0.11], tied: [0.333, 0.619], lead1to8: [0.379, 0.303], lead9plus: [0.449, 0.167] },
  '11-20': { trail9plus: [0.593, 0.132], trail1to8: [0.547, 0.189], tied: [0.163, 0.776], lead1to8: [0.196, 0.375], lead9plus: [0.258, 0.253] },
  '21-35': { trail9plus: [0.491, 0.131], trail1to8: [0.409, 0.192], tied: [0.112, 0.688], lead1to8: [0.112, 0.314], lead9plus: [0.128, 0.185] },
  '36-50': { trail9plus: [0.343, 0.107], trail1to8: [0.318, 0.181], tied: [0.066, 0.629], lead1to8: [0.067, 0.145], lead9plus: [0.079, 0.06] },
  '51-75': { trail9plus: [0.241, 0.071], trail1to8: [0.244, 0.143], tied: [0.04, 0.35], lead1to8: [0.042, 0.073], lead9plus: [0.028, 0.01] },
  '76-99': { trail9plus: [0.153, 0.059], trail1to8: [0.167, 0.084], tied: [0.037, 0.222], lead1to8: [0.031, 0.028], lead9plus: [0.019, 0.003] },
};

// §3b: P(Score innerhalb von 3 Snaps inkl. diesem), neutrale Uhr, [Down 1..4].
const SCORE_WITHIN_THREE_SNAPS: Record<YardBucket, readonly [number, number, number, number]> = {
  '1-5': [0.796, 0.903, 0.864, 0.764],
  '6-10': [0.612, 0.825, 0.821, 0.868],
  '11-20': [0.383, 0.626, 0.683, 0.813],
  '21-35': [0.175, 0.365, 0.444, 0.627],
  '36-50': [0.07, 0.116, 0.123, 0.092],
  '51-75': [0.025, 0.025, 0.023, 0.002],
  '76-99': [0.011, 0.011, 0.01, 0],
};

// §4a: je Pass-/Lauf-Snap. Takeaway fast überall gleich (1,7-2,1 %); Safety/Defensiv-TD nur tief in der eigenen Hälfte.
const TAKEAWAY_PER_SNAP = 0.019;
// [minYardsToEndzone der Offense, pSafety, pDefensiveTouchdown] je Snap.
const DEEP_OWN_TERRITORY: readonly (readonly [number, number, number])[] = [
  [98, 0.039, 0.009],
  [95, 0.016, 0.004],
  [90, 0.004, 0.004],
  [80, 0.0006, 0.003],
  [0, 0.00003, 0.0015],
];

// §5: FG-Quote (geblockt = verschossen), 2023-2025. [maxKickDistance, pMake]. Kick ≈ yardsToEndzone + 17.
const FIELD_GOAL_MAKE_BY_DISTANCE: readonly (readonly [number, number])[] = [
  [29, 0.978],
  [34, 0.972],
  [39, 0.908],
  [44, 0.839],
  [49, 0.761],
  [54, 0.742],
  [59, 0.636],
  [70, 0.447],
];
const KICK_DISTANCE_OFFSET = 17;

const NEUTRAL_LATE_SECONDS = 300;
const FINAL_MINUTE_SECONDS = 60;
const LOOKAHEAD_SNAPS = 3;

export interface DriveSituation {
  yardsToEndzone: number;
  /** 1-4; null = unbekannt (zählt wie 1st down). */
  down: number | null;
  distance: number | null;
  goalToGo: boolean;
  period: number;
  /** Restzeit im Viertel in Sekunden; null = unbekannt (neutral). */
  clockSeconds: number | null;
  /** Punkte der Offense minus Punkte der Defense im NFL-Spiel. */
  scoreDiff: number;
}

export interface DriveOdds {
  touchdown: number;
  fieldGoal: number;
}

export function yardBucket(yardsToEndzone: number): YardBucket {
  for (const [maxYards, bucket] of YARD_BUCKETS) if (yardsToEndzone <= maxYards) return bucket;
  return '76-99';
}

function downIndex(down: number | null): number {
  return down === null || down < 1 || down > 4 ? 0 : down - 1;
}

function distanceGroup(distance: number | null): number {
  if (distance === null || distance >= 10) return 3;
  if (distance <= 2) return 0;
  if (distance <= 5) return 1;
  return 2;
}

/** Nächste befüllte Distanzgruppe in der Zeile; ganz leer → 1st-down-Wert des Buckets. */
function nearestCell(row: DownDistanceRow, group: number, fallback: TdFg): TdFg {
  for (let offset = 0; offset < row.length; offset++) {
    const higher = row[group + offset];
    if (higher) return higher;
    const lower = row[group - offset];
    if (lower) return lower;
  }
  return fallback;
}

function lateScoreState(scoreDiff: number): LateScoreState {
  if (scoreDiff <= -9) return 'trail9plus';
  if (scoreDiff < 0) return 'trail1to8';
  if (scoreDiff === 0) return 'tied';
  return scoreDiff <= 8 ? 'lead1to8' : 'lead9plus';
}

/** Uhr-Sondertabelle (1st down), falls die Situation in eine fällt. */
function clockAdjustedFirstDown(situation: DriveSituation, bucket: YardBucket): TdFg | null {
  if (situation.clockSeconds === null) return null;
  if (situation.period === 2 && situation.clockSeconds <= FINAL_MINUTE_SECONDS) return Q2_FINAL_MINUTE_FIRST_DOWN[bucket];
  if (situation.period === 4 && situation.clockSeconds <= NEUTRAL_LATE_SECONDS) {
    return Q4_FINAL_FIVE_FIRST_DOWN[bucket][lateScoreState(situation.scoreDiff)];
  }
  return null;
}

/** P(TD) und P(FG) für den laufenden Drive. */
export function driveOdds(situation: DriveSituation): DriveOdds {
  const yards = Math.round(situation.yardsToEndzone);
  const bucket = yardBucket(yards);
  const down = downIndex(situation.down);
  const firstDown = DRIVE_SCORE_FIRST_DOWN[bucket];
  const neutral =
    situation.goalToGo && yards >= 1 && yards <= GOAL_TO_GO.length
      ? GOAL_TO_GO[yards - 1][down]
      : nearestCell(DRIVE_SCORE_BY_DOWN_DISTANCE[bucket][down], distanceGroup(situation.distance), firstDown);
  const clock = clockAdjustedFirstDown(situation, bucket);
  if (!clock) return { touchdown: neutral[0], fieldGoal: neutral[1] };
  // Uhr-Tabellen gibt es nur für 1st down: Down-Effekt als Verhältnis zur neutralen 1st-down-Zeile übertragen.
  const scale = (value: number, clockFirst: number, neutralFirst: number) => Math.min(1, neutralFirst > 0 ? (value * clockFirst) / neutralFirst : clockFirst);
  return { touchdown: scale(neutral[0], clock[0], firstDown[0]), fieldGoal: scale(neutral[1], clock[1], firstDown[1]) };
}

/** P(Score - TD oder FG - innerhalb der nächsten 3 Snaps). */
export function scoreSoon(yardsToEndzone: number, down: number | null): number {
  return SCORE_WITHIN_THREE_SNAPS[yardBucket(Math.round(yardsToEndzone))][downIndex(down)];
}

/** FG-Quote für einen Kick aus dieser Feldposition; außer Reichweite 0. */
export function fieldGoalMake(yardsToEndzone: number): number {
  const kickDistance = yardsToEndzone + KICK_DISTANCE_OFFSET;
  for (const [maxDistance, make] of FIELD_GOAL_MAKE_BY_DISTANCE) if (kickDistance <= maxDistance) return make;
  return 0;
}

/** P(Takeaway, Safety oder Defensiv-TD) in den nächsten 3 Snaps - für die DST, wenn der Gegner den Ball hat. */
export function defenseOddsSoon(offenseYardsToEndzone: number): number {
  const [, safety, defensiveTouchdown] = DEEP_OWN_TERRITORY.find(([minYards]) => offenseYardsToEndzone >= minYards) ?? DEEP_OWN_TERRITORY[DEEP_OWN_TERRITORY.length - 1];
  const perSnap = TAKEAWAY_PER_SNAP + safety + defensiveTouchdown;
  return 1 - (1 - perSnap) ** LOOKAHEAD_SNAPS;
}
