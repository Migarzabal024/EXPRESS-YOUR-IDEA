import { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUpToLine, Copy, ExternalLink, Group, RotateCcw, RotateCw, Trash2, Settings2, Ungroup } from 'lucide-react';
import { normalizeWebUrl, type CanvasElement } from '@eyi/core';
import { errorMessage, useApi } from '../api-context';
import { useAppStore } from '../state/app-store';
import { useCanvasStore } from './canvas-store';
import {
  FILL_COLORS,
  FONT_SIZES,
  HIGHLIGHTER_COLORS,
  HIGHLIGHTER_WIDTHS,
  INK_COLORS,
  NOTE_COLORS,
  PEN_WIDTHS,
  FONTS,
  clampOpacity,
  cssColor,
  fontCss,
  type ConnectionProps,
  type ShapeKind,
  type ShapeProps,
} from './model';
import { SHAPES, ShapeIcon } from './shapes';

type Kind = 'text' | 'note' | 'box' | 'arrow' | 'pen' | 'highlighter' | 'image' | 'audio' | 'group' | 'connection' | 'other';

function kindOf(el: CanvasElement): Kind {
  if (el.type === 'shape') return (el.properties as unknown as ShapeProps).shape === 'arrow' ? 'arrow' : 'box';
  if (el.type === 'drawing') return 'pen';
  if (el.type === 'group') return 'group';
  if (['text', 'note', 'highlighter', 'image', 'audio'].includes(el.type)) return el.type as Kind;
  return 'other';
}

const KIND_LABEL: Record<Kind, string> = {
  text: 'Texto',
  note: 'Nota',
  box: 'Forma',
  arrow: 'Flecha',
  pen: 'Dibujo',
  highlighter: 'Resaltado',
  image: 'Imagen',
  audio: 'Audio',
  group: 'Grupo',
  connection: 'Conexión',
  other: 'Elemento',
};

export function Swatches({
  colors,
  value,
  onChange,
  label,
}: {
  colors: { value: string; name: string }[];
  value: string | undefined;
  onChange(v: string): void;
  label: string;
}) {
  return (
    <div className="swatches swatches--sm" role="radiogroup" aria-label={label}>
      {colors.map((c) => (
        <button
          key={c.value}
          type="button"
          role="radio"
          aria-checked={(value ?? '') === c.value}
          aria-label={c.name}
          title={c.name}
          className={`swatch swatch--sm${c.value === 'none' ? ' swatch--none' : ''}${c.value === 'ink' ? ' swatch--ink' : ''}`}
          style={{ background: c.value === 'none' ? undefined : cssColor(c.value) }}
          onClick={() => onChange(c.value)}
        />
      ))}
    </div>
  );
}

export function Choice<T extends string | number>({
  options,
  value,
  onChange,
  label,
  render,
}: {
  options: T[];
  value: T | undefined;
  onChange(v: T): void;
  label: string;
  render?: (v: T) => React.ReactNode;
}) {
  return (
    <div className="segmented segmented--full" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o)} type="button" className="segmented__option" aria-pressed={o === value} onClick={() => onChange(o)}>
          {render ? render(o) : String(o)}
        </button>
      ))}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="prop-row">
      <span className="prop-row__label">{label}</span>
      {children}
    </div>
  );
}

function NumberField({ label, value, onChange }: { label: string; value: number; onChange(v: number): void }) {
  return (
    <label className="numfield">
      <span>{label}</span>
      <input
        type="number"
        value={Math.round(value)}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v)) onChange(v);
        }}
      />
    </label>
  );
}

/**
 * Enlace de un elemento a una página web. Se guarda al presionar Enter o al salir del campo;
 * vacío, lo quita. El link aparece como una etiqueta debajo del elemento.
 */
function LinkField({ value, onChange }: { value: string; onChange(v: string | null): void }) {
  const api = useApi();
  const notify = useAppStore((st) => st.notify);
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState('');
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    const text = draft.trim();
    if (!text) {
      setError('');
      if (value) onChange(null);
      return;
    }
    const url = normalizeWebUrl(text);
    if (!url) {
      setError('No es una dirección web. Ejemplo: ejemplo.com');
      return;
    }
    setError('');
    setDraft(url);
    if (url !== value) onChange(url);
  };
  return (
    <div className="link-field">
      <div className="link-field__row">
        <input
          className="input input--sm"
          value={draft}
          placeholder="ejemplo.com/pagina"
          aria-label="Enlace a una página web"
          aria-invalid={!!error}
          onChange={(e) => {
            setDraft(e.target.value);
            setError('');
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'Escape') {
              setDraft(value);
              setError('');
            }
          }}
        />
        {value && (
          <button
            type="button"
            className="icon-btn icon-btn--sm"
            title="Abrir en el navegador"
            aria-label="Abrir enlace en el navegador"
            onClick={() => api.system.openExternal(value).catch((err) => notify(errorMessage(err), 'error'))}
          >
            <ExternalLink size={14} />
          </button>
        )}
      </div>
      {error && <p className="link-field__error">{error}</p>}
    </div>
  );
}

/**
 * Control deslizante en porcentaje. Mientras se arrastra se ve el cambio en vivo y todo el
 * arrastre queda como un solo paso para Deshacer.
 */
function PercentSlider({
  label,
  value,
  min,
  onPreview,
}: {
  label: string;
  value: number;
  min: number;
  onPreview(v: number): void;
}) {
  const store = useCanvasStore;
  const inGesture = useRef(false);
  const end = () => {
    if (!inGesture.current) return;
    inGesture.current = false;
    store.getState().endGesture();
  };
  const pct = Math.round(value * 100);
  return (
    <label className="pct-slider">
      <input
        type="range"
        min={Math.round(min * 100)}
        max={100}
        step={5}
        value={pct}
        aria-label={label}
        aria-valuetext={`${pct} %`}
        onChange={(e) => {
          if (!inGesture.current) {
            inGesture.current = true;
            store.getState().beginGesture();
          }
          onPreview(Number(e.target.value) / 100);
        }}
        onPointerUp={end}
        onKeyUp={end}
        onBlur={end}
      />
      <output className="pct-slider__value">{pct} %</output>
    </label>
  );
}

/** Selector de tipografía: cada opción se muestra con su propia letra. */
export function FontSelect({ value, onChange, small }: { value: string | undefined; onChange(v: string): void; small?: boolean }) {
  const current = value ?? FONTS[0].id;
  return (
    <select
      className={`font-select${small ? ' font-select--sm' : ''}`}
      value={current}
      onChange={(e) => onChange(e.target.value)}
      aria-label="Tipografía"
      title="Tipografía"
      style={{ fontFamily: fontCss(current) }}
    >
      {FONTS.map((f) => (
        <option key={f.id} value={f.id} style={{ fontFamily: f.css }}>
          {f.name}
        </option>
      ))}
    </select>
  );
}

/** Selector de figura (rectángulo, rombo, cilindro…). */
export function ShapePicker({ value, onChange, wide }: { value: ShapeKind | undefined; onChange(v: ShapeKind): void; wide?: boolean }) {
  return (
    <div className={`shape-grid${wide ? ' shape-grid--wide' : ''}`} role="radiogroup" aria-label="Figura">
      {SHAPES.map((sh) => (
        <button
          key={sh.kind}
          type="button"
          role="radio"
          aria-checked={value === sh.kind}
          aria-label={sh.name}
          title={`${sh.name}: ${sh.hint}`}
          className="shape-btn"
          onClick={() => onChange(sh.kind)}
        >
          <ShapeIcon kind={sh.kind} />
        </button>
      ))}
    </div>
  );
}

const widthDot = (w: number) => <span className="width-dot" style={{ height: Math.min(14, Math.max(2, w / 2.2)) }} />;

/** Panel derecho: propiedades de lo seleccionado en el lienzo. */
export function PropertiesPanel() {
  const doc = useCanvasStore((s) => s.doc);
  const selection = useCanvasStore((s) => s.selection);
  const s = useCanvasStore.getState;

  const elements = selection.map((id) => doc.elements[id]).filter((x): x is CanvasElement => !!x);
  const connections = selection.map((id) => doc.connections[id]).filter((x) => !!x);

  if (elements.length === 0 && connections.length === 0) {
    return (
      <section className="panel">
        <div className="panel__head">
          <h2 className="panel__title">
            <Settings2 size={14} aria-hidden /> Propiedades
          </h2>
        </div>
        <p className="panel__hint">Selecciona algo en el lienzo para cambiar sus colores, tamaño y estilo.</p>
        <ul className="shortcuts">
          <li><kbd>Doble clic</kbd> escribir o editar</li>
          <li><kbd>Espacio</kbd> + arrastrar: moverse</li>
          <li><kbd>Ctrl</kbd> + rueda: zoom</li>
          <li><kbd>Ctrl Z</kbd> deshacer · <kbd>Ctrl Y</kbd> rehacer</li>
          <li><kbd>Ctrl D</kbd> duplicar · <kbd>Supr</kbd> eliminar</li>
          <li><kbd>Ctrl C</kbd> / <kbd>Ctrl V</kbd> copiar y pegar</li>
          <li>Manija redonda de arriba: girar</li>
          <li><kbd>Ctrl G</kbd> agrupar · <kbd>Ctrl Mayús G</kbd> desagrupar</li>
          <li><kbd>Ctrl ]</kbd> subir capa · <kbd>Ctrl [</kbd> bajar capa</li>
          <li><kbd>Mayús 1</kbd> ver todo</li>
          <li><kbd>Ctrl K</kbd> link (mientras escribes) · <kbd>G</kbd> grabar audio</li>
        </ul>
      </section>
    );
  }

  const kinds = new Set<Kind>([...elements.map(kindOf), ...(connections.length ? (['connection'] as Kind[]) : [])]);
  const kind: Kind | null = kinds.size === 1 ? [...kinds][0]! : null;
  const ids = elements.map((e) => e.id);
  const first = elements[0];
  const props = (first?.properties ?? {}) as Record<string, unknown>;
  const set = (patch: Record<string, unknown>) => s().patchProps(ids, patch);
  /** Cambio en vivo durante un arrastre (ver PercentSlider). */
  const preview = (patch: Record<string, unknown>) =>
    s().updateDuringGesture((doc) => {
      const elements = { ...doc.elements };
      for (const id of ids) {
        const el = elements[id];
        if (el) elements[id] = { ...el, properties: { ...el.properties, ...patch } };
      }
      return { ...doc, elements };
    });
  const opacityControls = (fillLabel: string) => (
    <>
      <Row label={fillLabel}>
        <PercentSlider label={fillLabel} value={clampOpacity(props['fillOpacity'])} min={0} onPreview={(v) => preview({ fillOpacity: v })} />
      </Row>
      <Row label="Intensidad del texto">
        <PercentSlider label="Intensidad del texto" value={clampOpacity(props['textOpacity'], 0.2)} min={0.2} onPreview={(v) => preview({ textOpacity: v })} />
      </Row>
    </>
  );
  const title =
    selection.length > 1 ? `${selection.length} elementos seleccionados` : KIND_LABEL[kind ?? 'other'];

  const textControls = (withColor: boolean) => (
    <>
      {withColor && (
        <Row label="Color del texto">
          <Swatches label="Color del texto" colors={INK_COLORS} value={(props['color'] as string) ?? 'ink'} onChange={(v) => set({ color: v })} />
        </Row>
      )}
      <Row label="Tipografía">
        <FontSelect value={props['fontFamily'] as string | undefined} onChange={(v) => set({ fontFamily: v })} />
      </Row>
      <Row label="Tamaño del texto">
        <Choice label="Tamaño del texto" options={FONT_SIZES} value={(props['fontSize'] as number) ?? 18} onChange={(v) => set({ fontSize: v })} />
      </Row>
    </>
  );

  return (
    <section className="panel">
      <div className="panel__head">
        <h2 className="panel__title">
          <Settings2 size={14} aria-hidden /> {title}
        </h2>
      </div>

      <div className="props-stack">
        {kind === 'note' && (
          <>
            <Row label="Color de la nota">
              <Swatches label="Color de la nota" colors={NOTE_COLORS} value={(props['fill'] as string) ?? '#FFE58A'} onChange={(v) => set({ fill: v })} />
            </Row>
            {opacityControls('Opacidad de la nota')}
            {textControls(false)}
          </>
        )}

        {kind === 'text' && textControls(true)}

        {kind === 'box' && (
          <>
            <Row label="Figura">
              <ShapePicker value={props['shape'] as ShapeKind} onChange={(v) => set({ shape: v })} />
            </Row>
            <Row label="Relleno">
              <Swatches label="Relleno" colors={FILL_COLORS} value={(props['fill'] as string) ?? 'none'} onChange={(v) => set({ fill: v })} />
            </Row>
            <Row label="Borde">
              <Swatches label="Color del borde" colors={INK_COLORS} value={(props['stroke'] as string) ?? 'ink'} onChange={(v) => set({ stroke: v })} />
            </Row>
            <Row label="Grosor del borde">
              <Choice label="Grosor del borde" options={[0, 1, 2, 4]} value={(props['strokeWidth'] as number) ?? 2} onChange={(v) => set({ strokeWidth: v })} render={(v) => (v === 0 ? 'Sin' : widthDot(v * 2))} />
            </Row>
            {opacityControls('Opacidad del relleno')}
            {textControls(true)}
          </>
        )}

        {(kind === 'arrow' || kind === 'connection') && (
          <>
            <Row label="Color">
              <Swatches
                label="Color de la flecha"
                colors={INK_COLORS}
                value={kind === 'arrow' ? ((props['stroke'] as string) ?? 'ink') : (((connections[0]?.properties as ConnectionProps)?.color) ?? 'ink')}
                onChange={(v) => (kind === 'arrow' ? set({ stroke: v }) : s().patchConnections(connections.map((c) => c!.id), { color: v }))}
              />
            </Row>
            <Row label="Grosor">
              <Choice
                label="Grosor"
                options={[1, 2, 4]}
                value={kind === 'arrow' ? ((props['strokeWidth'] as number) ?? 2) : (((connections[0]?.properties as ConnectionProps)?.width) ?? 2)}
                onChange={(v) => (kind === 'arrow' ? set({ strokeWidth: v }) : s().patchConnections(connections.map((c) => c!.id), { width: v }))}
                render={(v) => widthDot(v * 2)}
              />
            </Row>
            <Row label="Línea">
              <Choice
                label="Tipo de línea"
                options={['solid', 'dashed']}
                value={(kind === 'arrow' ? props['dashed'] : (connections[0]?.properties as ConnectionProps)?.dashed) ? 'dashed' : 'solid'}
                onChange={(v) =>
                  kind === 'arrow'
                    ? set({ dashed: v === 'dashed' })
                    : s().patchConnections(connections.map((c) => c!.id), { dashed: v === 'dashed' })
                }
                render={(v) => (v === 'solid' ? 'Continua' : 'Punteada')}
              />
            </Row>
          </>
        )}

        {kind === 'pen' && (
          <>
            <Row label="Color">
              <Swatches label="Color del trazo" colors={INK_COLORS} value={(props['color'] as string) ?? 'ink'} onChange={(v) => set({ color: v })} />
            </Row>
            <Row label="Grosor">
              <Choice label="Grosor" options={PEN_WIDTHS} value={props['width'] as number} onChange={(v) => set({ width: v })} render={widthDot} />
            </Row>
          </>
        )}

        {kind === 'highlighter' && (
          <>
            <Row label="Color">
              <Swatches label="Color del resaltador" colors={HIGHLIGHTER_COLORS} value={props['color'] as string} onChange={(v) => set({ color: v })} />
            </Row>
            <Row label="Grosor">
              <Choice label="Grosor" options={HIGHLIGHTER_WIDTHS} value={props['width'] as number} onChange={(v) => set({ width: v })} render={widthDot} />
            </Row>
          </>
        )}

        {(kind === 'image' || kind === 'audio') && elements.length === 1 && (
          <Row label="Archivo">
            <span className="prop-row__value">{String(props['title'] ?? '')}</span>
          </Row>
        )}

        {kind === 'group' && elements.length === 1 && (
          <p className="panel__hint">Doble clic sobre el grupo en el lienzo para entrar y editar sus partes. En el panel Capas puedes renombrarlo, ocultarlo o bloquearlo.</p>
        )}

        {elements.length === 1 && first && first.type !== 'group' && (
          <Row label="Posición y tamaño">
            <div className="numfields">
              <NumberField label="X" value={first.positionX} onChange={(v) => s().patchElements(ids, () => ({ positionX: v }))} />
              <NumberField label="Y" value={first.positionY} onChange={(v) => s().patchElements(ids, () => ({ positionY: v }))} />
              <NumberField label="An" value={first.width} onChange={(v) => s().patchElements(ids, () => ({ width: Math.max(16, v) }))} />
              <NumberField label="Al" value={first.height} onChange={(v) => s().patchElements(ids, () => ({ height: Math.max(16, v) }))} />
            </div>
          </Row>
        )}

        {elements.length === 1 && first && (
          <Row label="Giro">
            <div className="rotate-row">
              {first.type !== 'group' && (
                <NumberField
                  label="°"
                  value={first.rotation ?? 0}
                  onChange={(v) => s().rotateSelection(v - (first.rotation ?? 0))}
                />
              )}
              <button type="button" className="icon-btn icon-btn--sm" onClick={() => s().rotateSelection(-90)} title="Girar 90° a la izquierda" aria-label="Girar 90° a la izquierda">
                <RotateCcw size={15} />
              </button>
              <button type="button" className="icon-btn icon-btn--sm" onClick={() => s().rotateSelection(90)} title="Girar 90° a la derecha" aria-label="Girar 90° a la derecha">
                <RotateCw size={15} />
              </button>
              {first.type !== 'group' && !!first.rotation && (
                <button type="button" className="link" onClick={() => s().rotateSelection(-(first.rotation ?? 0))}>
                  Enderezar
                </button>
              )}
            </div>
          </Row>
        )}

        {elements.length === 1 && first && kind !== 'connection' && (
          <Row label="Enlace">
            <LinkField
              key={first.id}
              value={(props['link'] as string | undefined) ?? ''}
              onChange={(link) => set({ link: link ?? undefined })}
            />
          </Row>
        )}

        {(kind === 'text' || kind === 'note' || kind === 'box') && elements.length === 1 && (
          <p className="panel__hint">Haz doble clic en el elemento para escribir. Mientras escribes puedes usar negrita, cursiva, subrayado, resaltado y links (Ctrl+K).</p>
        )}
      </div>

      <div className="prop-actions">
        {elements.length > 0 && (
          <>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => s().reorderSelection('front')} title="Traer al frente">
              <ArrowUpToLine size={14} aria-hidden /> Al frente
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => s().reorderSelection('back')} title="Enviar atrás">
              <ArrowDownToLine size={14} aria-hidden /> Atrás
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => s().duplicateSelection()} title="Duplicar (Ctrl+D)">
              <Copy size={14} aria-hidden /> Duplicar
            </button>
            {elements.length >= 2 && (
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => s().groupSelection()} title="Agrupar (Ctrl+G)">
                <Group size={14} aria-hidden /> Agrupar
              </button>
            )}
            {elements.some((e) => e.type === 'group') && (
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => s().ungroupSelection()} title="Desagrupar (Ctrl+Mayús+G)">
                <Ungroup size={14} aria-hidden /> Desagrupar
              </button>
            )}
          </>
        )}
        <button type="button" className="btn btn--ghost btn--sm prop-actions__danger" onClick={() => s().deleteSelection()} title="Eliminar (Supr)">
          <Trash2 size={14} aria-hidden /> Eliminar
        </button>
      </div>
    </section>
  );
}
