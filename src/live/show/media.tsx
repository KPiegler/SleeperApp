import { useState, type CSSProperties } from 'react';
import { initials } from '../../lib/avatar';
import { espnTeamLogoUrl } from '../../lib/espnMedia';
import { readableTextOn } from './format';

/** Fantasy-Team- oder Owner-Bild; ohne Bild bzw. bei Ladefehler ein Monogramm in Teamfarbe. */
export function TeamAvatar({
  name,
  imageUrl,
  accent,
  className,
}: {
  name: string;
  imageUrl: string | null;
  accent: string;
  className?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = imageUrl != null && failedUrl !== imageUrl;
  const style = { '--avatar-accent': accent, color: readableTextOn(accent) } as CSSProperties;
  return (
    <span className={`ls-avatar ${className ?? ''}`} style={style}>
      {showImage ? (
        <img src={imageUrl} alt="" draggable={false} onError={() => setFailedUrl(imageUrl)} />
      ) : (
        <span className="ls-avatar-initials">{initials(name)}</span>
      )}
    </span>
  );
}

/** Spielerfoto; fällt auf das NFL-Logo und zuletzt auf Initialen zurück (Defense, Kicker ohne ESPN-ID). */
export function Headshot({
  url,
  nflTeam,
  name,
  className,
}: {
  url: string | null;
  nflTeam: string | null;
  name: string;
  className?: string;
}) {
  const [failed, setFailed] = useState<Set<string>>(() => new Set());
  const logoUrl = espnTeamLogoUrl(nflTeam);
  const source = [url, logoUrl].find((candidate): candidate is string => candidate != null && !failed.has(candidate));
  const isLogo = source != null && source === logoUrl;
  return (
    <span className={`ls-headshot ${isLogo ? 'ls-headshot-logo' : ''} ${className ?? ''}`}>
      {source ? (
        <img
          src={source}
          alt=""
          draggable={false}
          onError={() => setFailed((previous) => new Set(previous).add(source))}
        />
      ) : (
        <span className="ls-avatar-initials">{initials(name)}</span>
      )}
    </span>
  );
}

export function NflLogo({ abbr, className }: { abbr: string | null; className?: string }) {
  const [failed, setFailed] = useState(false);
  const url = espnTeamLogoUrl(abbr);
  if (!url || failed) return <span className={`ls-nfl-logo ls-nfl-logo-text ${className ?? ''}`}>{abbr ?? ''}</span>;
  return <img className={`ls-nfl-logo ${className ?? ''}`} src={url} alt={abbr ?? ''} draggable={false} onError={() => setFailed(true)} />;
}
