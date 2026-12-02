import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, Link2Off } from 'lucide-react';
import { create } from 'zustand';
import { normalizeWebUrl } from '@eyi/core';
import { errorMessage, useApi } from '../api-context';
import { useAppStore } from '../state/app-store';

/**
 * Cuadro para poner, cambiar o quitar un link en el texto que se está editando.
 * Se abre con Ctrl+K o con el botón de la barra de formato. Guarda la selección del texto
 * para devolverla al aplicar, porque al escribir en el cuadro el texto pierde el foco.
 */
interface LinkPromptState {
  open: boolean;
  x: number;
  y: number;
  range: Range | null;
  /** Texto en edición (el .rich con contentEditable). */
  host: HTMLElement | null;
  /** Link existente bajo la selección, si lo hay. */
  anchor: HTMLAnchorElement | null;
  close(): void;
}

const useLinkPrompt = create<LinkPromptState>((set) => ({
  open: false,
  x: 0,
  y: 0,
  range: null,
  host: null,
  anchor: null,
  close: () => set({ open: false, range: null, host: null, anchor: null }),
}));

/** Evento que pide al texto en edición que termine (guarde y salga de edición). */
export const FINISH_EDITING_EVENT = 'eyi-finish-editing';

export function isInLinkPrompt(node: EventTarget | null): boolean {
  return node instanceof Node && !!document.querySelector('.link-prompt')?.contains(node);
}

/** Abre el cuadro para la selección actual. No hace nada si no se está editando un texto. */
export function openLinkPrompt(): void {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return;
  const range = sel.getRangeAt(0);
  const start = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement;
  const host = start?.closest<HTMLElement>('.rich--editing');
  if (!host) return;
  const anchor = start?.closest<HTMLAnchorElement>('a[href]') ?? null;
  const rect = range.getBoundingClientRect();
  const hostRect = host.getBoundingClientRect();
  const ref = rect.width || rect.height ? rect : hostRect;
  useLinkPrompt.setState({
    open: true,
    x: Math.min(window.innerWidth - 340, Math.max(8, ref.left)),
    y: Math.min(window.innerHeight - 120, ref.bottom + 8),
    range: range.cloneRange(),
    host,
    anchor: anchor && host.contains(anchor) ? anchor : null,
  });
}

function restoreSelection(host: HTMLElement, range: Range | null) {
  host.focus({ preventScroll: true });
  if (!range) return;
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}

export function LinkPrompt() {
  const { open, x, y, range, host, anchor, close } = useLinkPrompt();
  const api = useApi();
  const notify = useAppStore((s) => s.notify);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setValue(anchor?.getAttribute('href') ?? '');
    setError('');
    requestAnimationFrame(() => input.current?.select());
  }, [open, anchor]);

  if (!open || !host) return null;

  /** Vuelve al texto, con la selección que tenía. */
  const back = () => {
    close();
    restoreSelection(host, range);
  };

  const apply = () => {
    const url = normalizeWebUrl(value);
    if (!url) {
      setError('Escribe una dirección web, por ejemplo: ejemplo.com');
      return;
    }
    close();
    restoreSelection(host, range);
    if (anchor) {
      anchor.setAttribute('href', url);
    } else if (!range || range.collapsed) {
      // Sin texto seleccionado: se escribe la dirección como link.
      const a = document.createElement('a');
      a.href = url;
      a.textContent = url;
      document.execCommand('insertHTML', false, a.outerHTML + '&nbsp;');
    } else {
      document.execCommand('createLink', false, url);
    }
  };

  const remove = () => {
    if (!anchor) return;
    close();
    host.focus({ preventScroll: true });
    const r = document.createRange();
    r.selectNodeContents(anchor);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(r);
    document.execCommand('unlink');
  };

  const openNow = async () => {
    const url = normalizeWebUrl(value);
    if (!url) {
      setError('Escribe una dirección web, por ejemplo: ejemplo.com');
      return;
    }
    try {
      await api.system.openExternal(url);
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };

  return createPortal(
    <div
      className="link-prompt"
      style={{ left: x, top: y }}
      role="dialog"
      aria-label="Enlace"
      onBlur={(e) => {
        // Si el foco se va a otro lado (no al cuadro ni al texto), se cierra y el texto termina.
        if (isInLinkPrompt(e.relatedTarget) || e.relatedTarget === host) return;
        close();
        host.dispatchEvent(new Event(FINISH_EDITING_EVENT));
      }}
    >
      <form
        className="link-prompt__row"
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
      >
        <input
          ref={input}
          className="link-prompt__input"
          value={value}
          placeholder="ejemplo.com/pagina"
          aria-label="Dirección web"
          aria-invalid={!!error}
          onChange={(e) => {
            setValue(e.target.value);
            setError('');
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape') {
              e.preventDefault();
              back();
            }
            if (e.key === 'Enter') {
              e.preventDefault();
              apply();
            }
          }}
        />
        <button type="submit" className="btn btn--primary btn--sm">
          {anchor ? 'Cambiar' : 'Poner link'}
        </button>
      </form>
      {error && <p className="link-prompt__error">{error}</p>}
      {anchor && (
        <div className="link-prompt__row link-prompt__row--actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={openNow}>
            <ExternalLink size={14} /> Abrir
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={remove}>
            <Link2Off size={14} /> Quitar link
          </button>
        </div>
      )}
    </div>,
    document.body,
  );
}
