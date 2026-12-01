import { useEffect, useRef, useState } from 'react';
import { Check, Monitor, Palette } from 'lucide-react';
import { THEMES, type Theme, type ThemeInfo } from '@eyi/core';
import { errorMessage, useApi } from '../api-context';
import { useAppStore } from '../state/app-store';

/** Muestra en miniatura de un tema: su papel, una línea de tinta y el trazo de resaltador. */
function ThemeSwatch({ theme }: { theme: Pick<ThemeInfo, 'paper' | 'surface' | 'ink' | 'marker'> }) {
  return (
    <svg className="theme-swatch" viewBox="0 0 36 24" aria-hidden="true">
      <rect width="36" height="24" rx="4" fill={theme.paper} />
      <rect width="10" height="24" fill={theme.surface} />
      <rect x="15" y="7" width="15" height="4" rx="1" fill={theme.marker} />
      <rect x="15" y="14" width="12" height="2" rx="1" fill={theme.ink} />
      <rect x="15" y="18" width="8" height="2" rx="1" fill={theme.ink} opacity="0.6" />
    </svg>
  );
}

/** Botón de la paleta: elige el tema de color de toda la aplicación. Se recuerda al volver a abrir. */
export function ThemeMenu() {
  const api = useApi();
  const settings = useAppStore((s) => s.settings);
  const setSettings = useAppStore((s) => s.setSettings);
  const notify = useAppStore((s) => s.notify);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const current = settings?.theme ?? 'system';

  useEffect(() => {
    if (!open) return;
    // Al abrir, el foco va al tema actual para poder recorrer la lista con las flechas.
    root.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [open]);

  const choose = async (theme: Theme) => {
    try {
      setSettings(await api.settings.update({ theme }));
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setOpen(false);
      root.current?.querySelector<HTMLButtonElement>('.icon-btn')?.focus();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...(root.current?.querySelectorAll<HTMLButtonElement>('.theme-item') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length];
    next?.focus();
  };

  return (
    <div className="theme-menu" ref={root} onKeyDown={onKeyDown}>
      <button
        className="icon-btn"
        title="Tema de color"
        aria-label="Tema de color"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Palette size={18} />
      </button>
      {open && (
        <div className="menu theme-menu__list" role="menu" aria-label="Tema de color">
          <button
            role="menuitemradio"
            aria-checked={current === 'system'}
            className="theme-item"
            onClick={() => choose('system')}
          >
            <span className="theme-item__icon">
              <Monitor size={16} />
            </span>
            <span className="theme-item__text">
              <span className="theme-item__name">Igual que Windows</span>
              <span className="theme-item__desc">Papel de día, Noche si Windows está en oscuro</span>
            </span>
            {current === 'system' && <Check size={16} className="theme-item__check" />}
          </button>
          <div className="theme-menu__sep" role="separator" />
          {THEMES.map((t) => (
            <button
              key={t.id}
              role="menuitemradio"
              aria-checked={current === t.id}
              className="theme-item"
              onClick={() => choose(t.id)}
            >
              <ThemeSwatch theme={t} />
              <span className="theme-item__text">
                <span className="theme-item__name">{t.name}</span>
                <span className="theme-item__desc">{t.description}</span>
              </span>
              {current === t.id && <Check size={16} className="theme-item__check" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
