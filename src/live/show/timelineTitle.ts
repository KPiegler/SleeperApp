import type { LiveEvent } from '../events/types';

/**
 * Ruhige Satzschreibung für den Verlauf. Die Event-Headlines sind für Inserts in Versalien
 * geschrieben ("FÜHRUNGSWECHSEL"); im Seitenpanel liest sich "Führungswechsel" besser.
 */
export function timelineTitle(event: LiveEvent): string {
  switch (event.type) {
    case 'touchdown':
      return 'Touchdown';
    case 'bigPlay':
      return event.kind === 'INT' ? 'Interception' : event.kind === 'FUMBLE_LOST' ? 'Fumble' : 'Big Play';
    case 'leadChange':
      return 'Führungswechsel';
    case 'matchupFinal':
      return 'Endstand';
    case 'matchupDecided':
      return 'Vorentscheidung';
    case 'winProbSwing':
      return 'Siegchance';
    case 'playerMilestone':
      return `${event.threshold} Punkte`;
    case 'teamMilestone':
      return `${event.threshold} Teampunkte`;
    case 'benchShame':
      return 'Bank-Check';
    case 'exPlayer':
      return 'Der Ex hat getroffen';
    case 'seasonRecord':
      return 'Saisonrekord';
    case 'playoffRace':
      return { in: 'Rein in die Playoffs', out: 'Raus aus den Playoffs', clinched: 'Playoffs gesichert', eliminated: 'Playoffs verpasst', reorder: 'Tabelle in Bewegung' }[event.change];
  }
}
