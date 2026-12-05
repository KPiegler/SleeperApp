export type FeatureCategory = 'alerts' | 'storylines' | 'layout' | 'motion' | 'sound' | 'data' | 'simulation';

export const CATEGORY_LABELS: Record<FeatureCategory, { title: string; description: string }> = {
  alerts: { title: 'Alerts', description: 'Einblendungen, wenn im Spiel etwas passiert.' },
  storylines: { title: 'Storylines', description: 'Liga-Geschichten rund um den Spieltag: Ex-Spieler, Rekorde, Playoff-Rennen.' },
  layout: { title: 'Layout', description: 'Aufbau der Show-Ansicht für Beamer, Monitor und Laptop.' },
  motion: { title: 'Motion', description: 'Animationen, Intro und Übergänge.' },
  sound: { title: 'Sound', description: 'Töne bei Touchdowns und Alerts, eigene Einlaufmusik pro Team.' },
  data: { title: 'Daten', description: 'Woher die Show ihre Live-Daten bekommt.' },
  simulation: { title: 'Simulation', description: 'Vergangenen Spieltag abspielen, um alles ohne laufende Spiele zu testen.' },
};

export type FeatureParamValue = number | boolean | string | number[];

export type FeatureParam =
  | { key: string; label: string; type: 'number'; default: number; min?: number; max?: number; step?: number; unit?: string }
  | { key: string; label: string; type: 'numberList'; default: number[]; unit?: string }
  | { key: string; label: string; type: 'boolean'; default: boolean }
  | { key: string; label: string; type: 'select'; default: string; options: Array<{ value: string; label: string }> };

export interface FeatureDefinition {
  id: string;
  category: FeatureCategory;
  title: string;
  /** Ein Satz: was das Feature macht. */
  description: string;
  /** Konkretes Beispiel, wie es auf dem Screen aussieht. */
  example: string;
  /** Wie man es ausprobiert (Vorschau-Button, Simulation, Live). */
  howToTest: string;
  defaultEnabled: boolean;
  params: FeatureParam[];
  /** Szenario, das der Vorschau-Button in der Simulation abspielt. */
  previewScenario?: string;
}

const PREVIEW_HINT = 'Klick auf „Vorschau“ spielt es sofort in der Simulation ab.';

/**
 * Zentrale Liste aller Watchparty-Features. Jede Funktion der Show ist hier mit Standardwert,
 * Beschreibung, Beispiel und Testanleitung registriert - das Einstellungs-Panel wird daraus
 * generiert, neue Features tauchen damit automatisch dort auf.
 */
export const FEATURES = [
  // Alerts
  {
    id: 'touchdown',
    category: 'alerts',
    title: 'Touchdown-Alarm',
    description: 'Vollbild-Insert, wenn ein Starter aus einem sichtbaren Matchup einen Touchdown macht.',
    example: '„TOUCHDOWN! Travis Kelce +8,20 Pkt.“ in Teamfarben mit Spielerfoto, Logo und Fantasy-Team.',
    howToTest: PREVIEW_HINT,
    defaultEnabled: true,
    params: [{ key: 'durationSec', label: 'Dauer', type: 'number', default: 6, min: 3, max: 12, step: 1, unit: 's' }],
    previewScenario: 'touchdown',
  },
  {
    id: 'smartAlerts',
    category: 'alerts',
    title: 'Smarte Alerts',
    description:
      'Was zum selben Moment gehört, kommt als EINE Einblendung: das Wichtigste groß, der Rest als Zusatzinfo darauf, Doppeltes fällt weg. Alle Playoff-Wechsel eines Moments zeigt eine Tabelle. Aus: jedes Ereignis einzeln wie früher.',
    example: 'Touchdown Kelce – darauf docken „Führungswechsel 104,20 : 98,10“ und „Playoff-Platz 6 → 4“ an, statt drei Einblendungen hintereinander.',
    howToTest: 'In der Simulation einen Spieltag abspielen; die Timeline zeigt weiter jedes einzelne Ereignis.',
    defaultEnabled: true,
    params: [
      { key: 'windowLiveSec', label: 'Moment-Fenster mit Echtzeit-Daten', type: 'number', default: 10, min: 3, max: 60, step: 1, unit: 's' },
      { key: 'windowFallbackSec', label: 'Moment-Fenster ohne Echtzeit-Daten', type: 'number', default: 30, min: 5, max: 120, step: 5, unit: 's' },
      { key: 'maxChips', label: 'Zusatzinfos je Einblendung', type: 'number', default: 2, min: 0, max: 4, step: 1 },
      { key: 'maxWaiting', label: 'Wartende Momente höchstens', type: 'number', default: 3, min: 1, max: 12, step: 1 },
    ],
  },
  {
    id: 'ownerWalkup',
    category: 'alerts',
    title: 'Owner-Moment',
    description: 'Beim Touchdown erscheinen zusätzlich Foto und Logo des Fantasy-Owners, auf Wunsch mit eigener Einlaufmusik.',
    example: 'Lisas Profilbild und Teamlogo fliegen ins TD-Insert, dazu ihr hochgeladener Sound.',
    howToTest: `Bild/Sound pro Team unter „Teams & Medien“ hochladen. ${PREVIEW_HINT}`,
    defaultEnabled: true,
    params: [],
    previewScenario: 'touchdown',
  },
  {
    id: 'bigPlay',
    category: 'alerts',
    title: 'Big Plays',
    description: 'Großes Insert für Interceptions, verlorene Fumbles und Raumgewinne ab 20 Yards eines Starters.',
    example: '„📈 28-Yard-Catch · Puka Nacua +3,80 Pkt.“',
    howToTest: PREVIEW_HINT,
    defaultEnabled: true,
    params: [{ key: 'minYards', label: 'Raumgewinn ab', type: 'number', default: 20, min: 10, max: 50, step: 5, unit: 'Yds' }],
    previewScenario: 'bigPlay',
  },
  {
    id: 'leadChange',
    category: 'alerts',
    title: 'Führungswechsel',
    description: 'Großes Insert, wenn in einem Matchup die Führung wechselt. Ab dem dritten Wechsel als „Ping-Pong-Match“.',
    example: '„FÜHRUNGSWECHSEL · Knights übernehmen 98,40 – 97,10“',
    howToTest: PREVIEW_HINT,
    defaultEnabled: true,
    params: [{ key: 'minMargin', label: 'Mindestvorsprung', type: 'number', default: 0.5, min: 0, max: 5, step: 0.5, unit: 'Pkt.' }],
    previewScenario: 'leadChange',
  },
  {
    id: 'matchupFinal',
    category: 'alerts',
    title: 'Matchup-Endstand',
    description: 'Vollbild-Endstand, sobald alle Starter beider Teams fertig sind - mit Sieger, Abstand und MVP.',
    example: '„FINAL · Knights 124,30 – 101,80 · MVP: Josh Allen 31,4“',
    howToTest: PREVIEW_HINT,
    defaultEnabled: true,
    params: [],
    previewScenario: 'matchupFinal',
  },
  {
    id: 'matchupDecided',
    category: 'alerts',
    title: 'Vorentscheidung',
    description: 'Hinweis, wenn ein Matchup praktisch entschieden ist, weil die restlichen Spieler den Rückstand realistisch nicht mehr aufholen.',
    example: '„VORENTSCHEIDUNG · Rückstand 38,5 – realistisch möglich noch 21“',
    howToTest: PREVIEW_HINT,
    defaultEnabled: true,
    params: [],
    previewScenario: 'matchupDecided',
  },
  {
    id: 'winProbSwing',
    category: 'alerts',
    title: 'Siegchance-Achterbahn',
    description: 'Großes Insert bei einem großen Sprung der Siegchance innerhalb kurzer Zeit.',
    example: '„📉 Knights: 78 % → 41 %“',
    howToTest: PREVIEW_HINT,
    defaultEnabled: true,
    params: [{ key: 'minSwingPct', label: 'Mindestsprung', type: 'number', default: 25, min: 10, max: 60, step: 5, unit: '%-Pkt.' }],
    previewScenario: 'winProbSwing',
  },
  {
    id: 'playerMilestone',
    category: 'alerts',
    title: 'Spieler-Meilensteine',
    description: 'Großes Insert, wenn ein Starter eine Punktemarke knackt.',
    example: '„🔥🔥 30 PUNKTE · Ja’Marr Chase“',
    howToTest: PREVIEW_HINT,
    defaultEnabled: true,
    params: [{ key: 'thresholds', label: 'Marken', type: 'numberList', default: [20, 30, 40], unit: 'Pkt.' }],
    previewScenario: 'playerMilestone',
  },
  {
    id: 'teamMilestone',
    category: 'alerts',
    title: 'Team-Meilensteine',
    description: 'Großes Insert, wenn ein Fantasy-Team eine Punktemarke erreicht.',
    example: '„💯 Knights knacken die 100“',
    howToTest: PREVIEW_HINT,
    defaultEnabled: true,
    params: [{ key: 'thresholds', label: 'Marken', type: 'numberList', default: [100, 120, 150], unit: 'Pkt.' }],
    previewScenario: 'teamMilestone',
  },
  {
    id: 'benchShame',
    category: 'alerts',
    title: 'Bank-Check',
    description: 'Augenzwinkerndes Insert, wenn ein Bankspieler mehr Punkte hat als der Starter, den er hätte ersetzen können.',
    example: '„🪑 Auf der Bank: 18,20 · In der Startelf: 3,10“',
    howToTest: PREVIEW_HINT,
    defaultEnabled: true,
    params: [{ key: 'minDiff', label: 'Mindestdifferenz', type: 'number', default: 8, min: 2, max: 20, step: 1, unit: 'Pkt.' }],
    previewScenario: 'benchShame',
  },
  // Storylines
  {
    id: 'exPlayer',
    category: 'storylines',
    title: 'Der Ex hat getroffen',
    description: 'Wenn ein Spieler, den jemand diese Saison gedroppt oder weggetradet hat, für ein anderes Team punktet.',
    example: '„💀 In Woche 4 gedroppt – jetzt Touchdown für die Knights“',
    howToTest: PREVIEW_HINT,
    defaultEnabled: true,
    params: [],
    previewScenario: 'exPlayer',
  },
  {
    id: 'seasonRecord',
    category: 'storylines',
    title: 'Saisonrekorde',
    description: 'Vollbild-Moment, wenn live ein Saisonrekord fällt (höchste Team-Punktzahl, bestes Spieler-Spiel).',
    example: '„NEUER SAISONREKORD · Knights 168,40 (bisher 161,20, Woche 7)“',
    howToTest: PREVIEW_HINT,
    defaultEnabled: true,
    params: [],
    previewScenario: 'seasonRecord',
  },
  {
    id: 'playoffRace',
    category: 'storylines',
    title: 'Playoff-Rennen',
    description: 'Live-Tabelle „Wenn es jetzt endet“ mit Playoff-Linie, plus Insert, wenn ein Team rein- oder rausrutscht. Stellt sich die Tabelle um, zeigt eine Vollbild-Tabelle langsam jeden Platzwechsel.',
    example: '„↗ Knights springen auf Platz 6 – Playoffs!“',
    howToTest: PREVIEW_HINT,
    defaultEnabled: true,
    params: [
      { key: 'tableCooldownSec', label: 'Große Tabelle frühestens alle', type: 'number', default: 45, min: 0, max: 600, step: 15, unit: 's' },
    ],
    previewScenario: 'playoffRace',
  },
  {
    id: 'leverageSpotlight',
    category: 'storylines',
    title: 'Alles hängt an …',
    description: 'Zeigt pro Matchup den noch spielenden Spieler, von dem die Siegchance am stärksten abhängt.',
    example: '„🎯 Alles hängt an Bijan Robinson: 68 % mit 15+ Pkt., 22 % ohne“',
    howToTest: 'In der Simulation einen Zeitpunkt mit engen Matchups wählen (z. B. So. 22:00).',
    defaultEnabled: true,
    params: [],
  },
  {
    id: 'redZoneBadge',
    category: 'storylines',
    title: 'Red-Zone-Markierung',
    description: 'Markiert Starter, deren NFL-Team gerade in der Red Zone ist, mit Down & Distance.',
    example: '„1st & Goal at KC 4“ am Spieler',
    howToTest: 'Simulation laufen lassen, Red-Zone-Drives tauchen regelmäßig auf.',
    defaultEnabled: true,
    params: [],
  },
  // Layout
  {
    id: 'spotlightRotation',
    category: 'layout',
    title: 'Konferenz-Regie',
    description: 'Wählt automatisch das spannendste Matchup fürs Spotlight: wer gleich punkten kann (Feldposition, Down, Uhr; echte NFL-Daten 2018-2025), Crunchtime, Duelle, Enge. Sind mehrere gleich spannend, kommt die Konferenz; in Halbzeit/Pausen Konferenz bzw. Ticker. Fair wie eine Radio-Konferenz.',
    example: '1st & Goal bei Falken → Spotlight dorthin, bevor der Touchdown fällt; drei Drives gleichzeitig in der Red Zone → Konferenz',
    howToTest: 'Show in der Simulation laufen lassen; mit Taste A/S/K zwischen Auto, Spotlight und Konferenz wechseln, ? zeigt alle Tasten.',
    defaultEnabled: true,
    params: [
      { key: 'minDwellSec', label: 'Spotlight mindestens', type: 'number', default: 25, min: 10, max: 120, step: 5, unit: 's' },
      { key: 'maxDwellSec', label: 'Spotlight höchstens', type: 'number', default: 60, min: 20, max: 300, step: 5, unit: 's' },
      { key: 'conferenceMaxGapSec', label: 'Konferenz spätestens alle', type: 'number', default: 180, min: 60, max: 600, step: 30, unit: 's' },
      { key: 'conferenceSec', label: 'Konferenz-Dauer', type: 'number', default: 15, min: 5, max: 60, step: 5, unit: 's' },
      { key: 'cutInCooldownSec', label: 'Zwischenschaltung frühestens alle', type: 'number', default: 30, min: 10, max: 120, step: 5, unit: 's' },
    ],
  },
  {
    id: 'eventTimeline',
    category: 'layout',
    title: 'Event-Verlauf',
    description: 'Seitenleiste mit den letzten Ereignissen des Tages; neue Ereignisse schieben sich oben rein.',
    example: '„19:42 TD Kelce · 19:40 Führungswechsel …“',
    howToTest: 'Show-Ansicht auf Beamer/großem Monitor, Simulation laufen lassen.',
    defaultEnabled: true,
    params: [{ key: 'maxItems', label: 'Einträge', type: 'number', default: 8, min: 3, max: 20, step: 1 }],
  },
  {
    id: 'nflGameStrip',
    category: 'layout',
    title: 'NFL-Spielleiste',
    description: 'Leiste mit allen NFL-Spielen: Stand, Viertel, Uhr, Ballbesitz.',
    example: '„KC 21 – 17 BUF · Q3 4:12 · 🏈 KC“',
    howToTest: 'Simulation laufen lassen.',
    defaultEnabled: true,
    params: [],
  },
  {
    id: 'staleBadge',
    category: 'layout',
    title: 'Daten-Status',
    description: 'Warnt sichtbar, wenn die Daten nicht mehr aktuell sind (WLAN weg, API down).',
    example: '„⚠ Stand 19:42 – keine Verbindung“',
    howToTest: 'Vorschau spielt einen ESPN-Ausfall ab.',
    defaultEnabled: true,
    params: [{ key: 'afterSec', label: 'Warnen nach', type: 'number', default: 60, min: 20, max: 300, step: 10, unit: 's' }],
    previewScenario: 'espnOffline',
  },
  {
    id: 'wakeLock',
    category: 'layout',
    title: 'Bildschirm wach halten',
    description: 'Verhindert, dass Laptop oder Monitor während der Show in den Ruhezustand gehen.',
    example: 'Bildschirm bleibt 8 Stunden an, ohne Maus zu bewegen.',
    howToTest: 'Show starten und Energiesparzeit abwarten (funktioniert nur über https oder localhost).',
    defaultEnabled: true,
    params: [],
  },
  // Motion
  {
    id: 'introSequence',
    category: 'motion',
    title: 'Show-Intro',
    description: 'Aufbau-Animation beim Start der Show: Liga-Logo, dann fliegen alle Matchups ein.',
    example: 'Wie ein TV-Opener: „KNIGHTMARE LEAGUE · WEEK 14“, Matchups slammen nacheinander rein.',
    howToTest: 'Show-Ansicht öffnen oder Vorschau klicken.',
    defaultEnabled: true,
    params: [],
    previewScenario: 'intro',
  },
  {
    id: 'introOpponents',
    category: 'motion',
    title: 'Intro: Duelle',
    description: 'Nach den Matchups zeigt das Intro jedes Duell als TV-Gegenüberstellung: eigene Bilder groß, Stimmung, Direktvergleich und Fun Facts.',
    example: '„REVANCHE · Week 6: Lisa verlor mit 3,3 Punkten“, dann Bilanz 6–3, Ø Punkte, letztes Duell, Siegchance.',
    howToTest: 'Show starten: ab der Matchup-Liste blätterst du wie in einer Präsentation (→/Klick weiter, ← zurück, Esc überspringt). Aus = kurzes Intro auf Zeit wie bisher.',
    defaultEnabled: true,
    params: [],
    previewScenario: 'intro',
  },
  {
    id: 'teamPalette',
    category: 'layout',
    title: 'Teamfarben',
    description: 'Farbpalette für die Fantasy-Teams: Avatare, Siegchance-Balken, Alerts und Übergänge.',
    example: '„Klassisch“ = Indigo, Orange, Cyan …; „Stadion“ und „Retro“ als Alternativen.',
    howToTest: 'Palette wählen, die Show übernimmt sie sofort.',
    defaultEnabled: true,
    params: [
      {
        key: 'palette',
        label: 'Palette',
        type: 'select',
        default: 'classic',
        options: [
          { value: 'classic', label: 'Klassisch' },
          { value: 'stadium', label: 'Stadion' },
          { value: 'retro', label: 'Retro' },
        ],
      },
    ],
  },
  {
    id: 'spotlightTransitions',
    category: 'motion',
    title: 'Übergänge',
    description: 'TV-Übergang bei jedem Matchup- und Ansichtswechsel; gleiche Elemente (Spielerfoto → Touchdown) fliegen an ihren neuen Platz.',
    example: '„Stinger“: zwei Tore in den Teamfarben schlagen zu, „Julian vs Lisa“, die Tore gehen auf. Bei Konferenz/Ticker steht der Ansichtsname.',
    howToTest: 'Vorschau /live-show/preview: Matchup wechseln (1–5, ←/→) oder Ansicht (K, T, S).',
    defaultEnabled: true,
    params: [
      {
        key: 'style',
        label: 'Stil',
        type: 'select',
        default: 'stinger',
        options: [
          { value: 'stinger', label: 'Stinger (Tore in Teamfarben)' },
          { value: 'wipe', label: 'Wipe (Teamfarben-Streifen)' },
          { value: 'sweep', label: 'Sweep (Band fegt durch)' },
          { value: 'fade', label: 'Ruhiger Crossfade' },
        ],
      },
    ],
  },
  {
    id: 'recapShow',
    category: 'motion',
    title: 'Spieltags-Zeugnis',
    description: 'Nach dem letzten Spiel läuft automatisch eine Recap-Show: Sieger, beste Spieler, größte Comebacks, Rekorde.',
    example: '6–8 Slides mit Build-up, ideal als Abschluss und Screenshot für die Gruppe.',
    howToTest: PREVIEW_HINT,
    defaultEnabled: true,
    params: [{ key: 'slideSec', label: 'Dauer je Slide', type: 'number', default: 8, min: 4, max: 20, step: 1, unit: 's' }],
    previewScenario: 'recap',
  },
  {
    id: 'reducedMotion',
    category: 'motion',
    title: 'Weniger Bewegung',
    description: 'Ersetzt große Bewegungen durch Überblendungen (z. B. für schwächere Laptops).',
    example: 'Inserts blenden ein statt hereinzufliegen.',
    howToTest: 'Einschalten und Vorschau eines Alerts klicken.',
    defaultEnabled: false,
    params: [],
  },
  // Sound
  {
    id: 'touchdownHorn',
    category: 'sound',
    title: 'Touchdown-Horn',
    description: 'Stadion-Horn beim Touchdown (wenn kein eigener Team-Sound hinterlegt ist).',
    example: 'Kurzes Air-Horn-Motiv beim TD-Insert.',
    howToTest: PREVIEW_HINT,
    defaultEnabled: true,
    params: [{ key: 'volume', label: 'Lautstärke', type: 'number', default: 80, min: 0, max: 100, step: 5, unit: '%' }],
    previewScenario: 'touchdown',
  },
  {
    id: 'walkupSounds',
    category: 'sound',
    title: 'Team-Sounds',
    description: 'Spielt beim Touchdown den pro Fantasy-Team hochgeladenen Sound.',
    example: 'Lisas Einlaufmusik beim TD ihres Spielers.',
    howToTest: `Sound unter „Teams & Medien“ hochladen. ${PREVIEW_HINT}`,
    defaultEnabled: true,
    params: [{ key: 'maxSec', label: 'Maximale Länge', type: 'number', default: 8, min: 2, max: 20, step: 1, unit: 's' }],
    previewScenario: 'touchdown',
  },
  {
    id: 'alertSounds',
    category: 'sound',
    title: 'Alert-Sounds',
    description: 'Kurze Akzent-Sounds bei Führungswechsel, Meilensteinen und Endstand.',
    example: 'Swoosh bei Inserts, Fanfare beim Endstand.',
    howToTest: PREVIEW_HINT,
    defaultEnabled: true,
    params: [{ key: 'volume', label: 'Lautstärke', type: 'number', default: 60, min: 0, max: 100, step: 5, unit: '%' }],
    previewScenario: 'leadChange',
  },
  // Daten
  {
    id: 'liveSocket',
    category: 'data',
    title: 'Echtzeit-Daten (Sleeper-Socket)',
    description:
      'Punkte und Stats kommen per Push über Sleepers eigenen Live-Kanal statt nur per Abfrage alle 15 s. Aus: reines Polling. Fällt der Socket aus, übernimmt automatisch das Polling.',
    example: 'Ein Catch zählt nach 1-2 s auf dem Screen statt nach bis zu 1-10 min (Sleeper-REST ist im CDN gecacht).',
    howToTest: 'Während eines laufenden NFL-Spiels einschalten und Punkte mit der Sleeper-App vergleichen. Wirkt nicht in der Simulation.',
    defaultEnabled: true,
    params: [],
  },
  {
    id: 'tvSync',
    category: 'data',
    title: 'TV-Sync (Spoiler-Schutz)',
    description:
      'Hält die ganze Show so weit zurück, wie euer Fernseher hinter live liegt (Stream/RedZone): Punkte, Spielstände, Alerts und Ton erscheinen erst, wenn der Spielzug im TV gelaufen ist. Gemessen wird per Tipp auf den Snap.',
    example: 'DAZN läuft 63 s hinter live → der Touchdown-Alarm kommt kurz nachdem ihr den TD im TV gesehen habt, nicht 60 s vorher.',
    howToTest: 'Live-Show starten, in der Leiste unten „TV“ antippen: Spiel wählen, beim Snap tippen, Uhr aus der TV-Einblendung eingeben. Wirkt nicht in der Simulation.',
    defaultEnabled: true,
    params: [
      { key: 'startDelaySec', label: 'Start-Verzögerung bis zur ersten Messung', type: 'number', default: 60, min: 0, max: 600, step: 5, unit: 's' },
      { key: 'marginSec', label: 'Sicherheitsabstand auf die Messung', type: 'number', default: 3, min: 0, max: 15, step: 1, unit: 's' },
      { key: 'revealAfterSnapSec', label: 'Spielzug gilt als gezeigt nach Snap', type: 'number', default: 10, min: 0, max: 30, step: 1, unit: 's' },
      { key: 'pointsWithPlay', label: 'Punkte zusammen mit dem Spielzug zeigen (aus: erst nach Eingang, ca. 20 s nach dem Alert)', type: 'boolean', default: true },
    ],
  },
  // Simulation
  {
    id: 'simulation',
    category: 'simulation',
    title: 'Simulationsmodus',
    description: 'Spielt einen vergangenen Spieltag mit echten Plays und echtem Zeitverlauf ab - zum Testen ohne laufende NFL-Spiele.',
    example: 'Woche 11 wie gespielt, ganzer Sonntag in 20 Minuten, inkl. Alert-Statistik.',
    howToTest: 'Einschalten, Woche wählen, in der Show-Ansicht die Steuerleiste nutzen.',
    defaultEnabled: false,
    params: [
      { key: 'sourceWeek', label: 'Abgespielte Woche', type: 'number', default: 11, min: 1, max: 18, step: 1 },
      {
        key: 'lineups',
        label: 'Matchups',
        type: 'select',
        default: 'asPlayed',
        options: [
          { value: 'asPlayed', label: 'Wie gespielt (echte Lineups der Woche)' },
          { value: 'currentWeek', label: 'Aktuelle Woche, Leistungen aus der abgespielten Woche' },
        ],
      },
      { key: 'speed', label: 'Geschwindigkeit', type: 'number', default: 30, min: 1, max: 600, step: 1, unit: 'x' },
    ],
  },
] as const satisfies readonly FeatureDefinition[];

export type FeatureId = (typeof FEATURES)[number]['id'];

export function getFeature(id: FeatureId): FeatureDefinition {
  const feature = FEATURES.find((f) => f.id === id);
  if (!feature) throw new Error(`Unbekanntes Feature: ${id}`);
  return feature;
}
