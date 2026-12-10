import type { InsertIcon } from './inserts/insertContent';

/** Linien-Icons im 24er-Raster; scharf auf dem Beamer, anders als Emoji. */
const ICON_PATHS: Record<InsertIcon, string[]> = {
  football: [
    'M4.5 19.5c-1.2-4.6.3-9.4 3.7-12.8s8.2-4.9 12.8-3.7c1.2 4.6-.3 9.4-3.7 12.8s-8.2 4.9-12.8 3.7Z',
    'M9 15l6-6',
    'M10.5 10.5l3 3M12 9l3 3M9 12l3 3',
  ],
  swap: ['M7 4 3 8l4 4', 'M3 8h14', 'M17 12l4 4-4 4', 'M21 16H7'],
  flame: ['M12 22c4 0 7-2.7 7-6.6 0-3.9-2.6-6.2-4.4-8.9-.5 2-1.6 3.3-2.8 3.9.2-3.2-1.2-6.4-4.3-8.4.3 3.7-3.5 6.4-3.5 11.3C4 19.3 7.6 22 12 22Z', 'M12 22c-1.8 0-3-1.2-3-2.9 0-1.9 1.6-2.9 2.2-4.6 1.3 1 3.8 2.6 3.8 4.6 0 1.7-1.2 2.9-3 2.9Z'],
  bolt: ['M13 2 4 14h7l-1 8 9-12h-7l1-8Z'],
  ghost: ['M5 21V10a7 7 0 0 1 14 0v11l-2.4-1.8L14.3 21 12 19.2 9.7 21l-2.3-1.8L5 21Z', 'M9.5 10.5h.01M14.5 10.5h.01'],
  lock: ['M6 11h12v10H6z', 'M8.5 11V7.5a3.5 3.5 0 0 1 7 0V11', 'M12 15v2.5'],
  gauge: ['M3.5 17a8.5 8.5 0 1 1 17 0', 'M12 17l4.5-5.5', 'M12 17h.01'],
  hundred: ['M4 7v10', 'M10.5 7a2.5 2.5 0 0 1 2.5 2.5v5a2.5 2.5 0 0 1-5 0v-5A2.5 2.5 0 0 1 10.5 7Z', 'M18.5 7a2.5 2.5 0 0 1 2.5 2.5v5a2.5 2.5 0 0 1-5 0v-5A2.5 2.5 0 0 1 18.5 7Z'],
  chair: ['M7 3v9h10V3', 'M5 12h14v3H5z', 'M7 15v6M17 15v6'],
  crown: ['M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8Z', 'M5 19h14'],
  trophy: ['M8 4h8v5a4 4 0 0 1-8 0V4Z', 'M8 6H4.5a3.5 3.5 0 0 0 3.8 4.5M16 6h3.5a3.5 3.5 0 0 1-3.8 4.5', 'M12 13v4', 'M8 21h8l-1-4H9l-1 4Z'],
  ladder: ['M4 20h4v-6h4V9h4V4h4', 'M16 4h4v4'],
  interception: ['M3 12h11', 'M10 8l4 4-4 4', 'M17 5v14', 'M21 5v14'],
  fumble: ['M12 3v4M12 17v4M3 12h4M17 12h4', 'M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z'],
  target: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z'],
  alert: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M12 7.5v5.5', 'M12 16.5h.01'],
  check: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M8 12.5l2.7 2.7L16 9.8'],
  cross: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M9 9l6 6M15 9l-6 6'],
};

export function ShowIcon({ name, className }: { name: InsertIcon; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICON_PATHS[name].map((path) => (
        <path key={path} d={path} />
      ))}
    </svg>
  );
}
