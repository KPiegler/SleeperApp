import { useState, type CSSProperties } from 'react';
import { motion, type Transition } from 'motion/react';
import { IDENTITY_TRANSITION } from './identity';
import { initials } from '../../lib/avatar';
import { espnTeamLogoUrl } from '../../lib/espnMedia';
import { readableTextOn } from './format';

/** Fantasy-Team- oder Owner-Bild; ohne Bild bzw. bei Ladefehler ein Monogramm in Teamfarbe. */
export function TeamAvatar({
  name,
  imageUrl,
  accent,
  className,
  layoutId,
}: {
  name: string;
  imageUrl: string | null;
  accent: string;
  className?: string;
  /** Shared-Layout-ID (siehe identity.tsx); der Aufrufer remountet per key, wenn sie wechselt. */
  layoutId?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = imageUrl != null && failedUrl !== imageUrl;
  const style = { '--avatar-accent': accent, color: readableTextOn(accent) } as CSSProperties;
  return (
    <motion.span className={`ls-avatar ${className ?? ''}`} style={style} layoutId={layoutId} transition={IDENTITY_TRANSITION}>
      {showImage ? (
        <img src={imageUrl} alt="" draggable={false} onError={() => setFailedUrl(imageUrl)} />
      ) : (
        <span className="ls-avatar-initials">{initials(name)}</span>
      )}
    </motion.span>
  );
}

/** Spielerfoto; fällt auf das Ersatzbild (ESPN), dann das NFL-Logo und zuletzt auf Initialen zurück. */
export function Headshot({
  url,
  fallbackUrl = null,
  logo = false,
  nflTeam,
  name,
  className,
  layoutId,
  layoutTransition = IDENTITY_TRANSITION,
}: {
  url: string | null;
  fallbackUrl?: string | null;
  /** Bild ist ein Teamlogo (Defense): eingepasst statt als Foto beschnitten. */
  logo?: boolean;
  nflTeam: string | null;
  name: string;
  className?: string;
  layoutId?: string;
  layoutTransition?: Transition;
}) {
  const [failed, setFailed] = useState<Set<string>>(() => new Set());
  const logoUrl = espnTeamLogoUrl(nflTeam);
  const source = [url, fallbackUrl, logoUrl].find((candidate): candidate is string => candidate != null && !failed.has(candidate));
  const isLogo = source != null && (logo || source === logoUrl);
  return (
    <motion.span
      className={`ls-headshot ${isLogo ? 'ls-headshot-logo' : ''} ${className ?? ''}`}
      layoutId={layoutId}
      transition={layoutTransition}
    >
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
    </motion.span>
  );
}

export function NflLogo({ abbr, className }: { abbr: string | null; className?: string }) {
  const [failed, setFailed] = useState(false);
  const url = espnTeamLogoUrl(abbr);
  if (!url || failed) return <span className={`ls-nfl-logo ls-nfl-logo-text ${className ?? ''}`}>{abbr ?? ''}</span>;
  return <img className={`ls-nfl-logo ${className ?? ''}`} src={url} alt={abbr ?? ''} draggable={false} onError={() => setFailed(true)} />;
}
