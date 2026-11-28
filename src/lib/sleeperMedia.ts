/**
 * Bild-URLs aus Sleepers CDN (reine URL-Builder, direkt per <img src>). Sleepers Doku nennt nur
 * Avatare (sleepercdn.com/avatars/<id>); Spielerfotos und Teamlogos nutzt Sleepers eigene App,
 * sind aber undokumentiert - deshalb immer mit Fallback (ESPN, dann Initialen) einbinden.
 * Geprüft 2026-11-27: 200 image/jpeg bzw. image/png, auch für Headless-Browser.
 */
export function sleeperHeadshotUrl(sleeperPlayerId: string | null | undefined): string | null {
  if (!sleeperPlayerId) return null;
  return `https://sleepercdn.com/content/nfl/players/thumb/${sleeperPlayerId}.jpg`;
}

export function sleeperTeamLogoUrl(sleeperAbbr: string | null | undefined): string | null {
  if (!sleeperAbbr) return null;
  return `https://sleepercdn.com/images/team_logos/nfl/${sleeperAbbr.toLowerCase()}.png`;
}
