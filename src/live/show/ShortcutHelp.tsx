import { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { IDENTITY_TRANSITION } from './identity';

export interface ShortcutHelpProps {
  open: boolean;
  onClose(): void;
  shortcuts: Array<{ keys: string[]; label: string }>;
}

const RANGE_SEPARATORS = new Set(['–', '-', '/']);

/** Ruhige Tastenübersicht über der Show: Tasten als Keycaps, Escape oder Klick daneben schließt. */
export function ShortcutHelp({ open, onClose, shortcuts }: ShortcutHelpProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="shortcut-help"
          className="ls-help-layer"
          onClick={onClose}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ ...IDENTITY_TRANSITION, duration: 0.3 }}
        >
          <motion.section
            className="ls-help"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ls-help-title"
            onClick={(event) => event.stopPropagation()}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={IDENTITY_TRANSITION}
          >
            <header className="ls-help-head">
              <h2 id="ls-help-title">Tastenkürzel</h2>
              <button type="button" className="ls-help-close" onClick={onClose} aria-label="Tastenkürzel schließen">
                <kbd>Esc</kbd>
              </button>
            </header>
            <dl className="ls-help-list">
              {shortcuts.map((shortcut) => (
                <div key={shortcut.label} className="ls-help-row">
                  <dt>
                    {shortcut.keys.map((key) =>
                      // Bereichszeichen wie in "1 – 5" sind keine Taste.
                      RANGE_SEPARATORS.has(key) ? (
                        <span key={key} className="ls-help-sep">
                          {key}
                        </span>
                      ) : (
                        <kbd key={key}>{key}</kbd>
                      ),
                    )}
                  </dt>
                  <dd>{shortcut.label}</dd>
                </div>
              ))}
            </dl>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
