import { useCanvasStore } from './canvas-store';
import {
  FILL_COLORS,
  HIGHLIGHTER_COLORS,
  HIGHLIGHTER_WIDTHS,
  INK_COLORS,
  NOTE_COLORS,
  PEN_WIDTHS,
} from './model';
import { FontSelect, ShapePicker, Swatches } from './PropertiesPanel';

const HINTS: Partial<Record<string, string>> = {
  text: 'Haz clic donde quieras escribir.',
  note: 'Haz clic para pegar una nota y empieza a escribir.',
  rect: 'Arrastra para dibujar el rectángulo (Mayús: cuadrado). Doble clic para escribir adentro.',
  ellipse: 'Arrastra para dibujar el círculo (Mayús: perfecto). Doble clic para escribir adentro.',
  shape: 'Elige la figura y arrástrala en el lienzo. Doble clic para escribir adentro.',
  arrow: 'Arrastra de un elemento a otro para relacionarlos, o en un espacio vacío para una flecha suelta.',
  pen: 'Dibuja con el mouse o el lápiz digital.',
  highlighter: 'Marca encima de cualquier cosa: textos, imágenes o dibujos.',
  hand: 'Arrastra para moverte por el lienzo.',
};

/** Barra flotante con el estilo de la herramienta activa (colores y grosor). */
export function ToolOptions() {
  const tool = useCanvasStore((s) => s.tool);
  const style = useCanvasStore((s) => s.toolStyle);
  const setStyle = useCanvasStore((s) => s.setToolStyle);
  const hint = HINTS[tool];
  if (!hint) return null;

  let controls: React.ReactNode = null;
  const font = <FontSelect small value={style.fontFamily} onChange={(v) => setStyle({ fontFamily: v })} />;
  if (tool === 'note') {
    controls = (
      <>
        <Swatches label="Color de la nota" colors={NOTE_COLORS} value={style.noteFill} onChange={(v) => setStyle({ noteFill: v })} />
        <span className="toolopts__sep" />
        {font}
      </>
    );
  } else if (tool === 'rect' || tool === 'ellipse' || tool === 'shape') {
    controls = (
      <>
        {tool === 'shape' && (
          <>
            <ShapePicker wide value={style.shapeKind} onChange={(v) => setStyle({ shapeKind: v })} />
            <span className="toolopts__break" />
          </>
        )}
        <Swatches label="Relleno" colors={FILL_COLORS} value={style.shapeFill} onChange={(v) => setStyle({ shapeFill: v })} />
        <span className="toolopts__sep" />
        <Swatches label="Borde" colors={INK_COLORS} value={style.shapeStroke} onChange={(v) => setStyle({ shapeStroke: v })} />
        <span className="toolopts__sep" />
        {font}
      </>
    );
  } else if (tool === 'text') {
    controls = (
      <>
        <Swatches label="Color del texto" colors={INK_COLORS} value={style.textColor} onChange={(v) => setStyle({ textColor: v })} />
        <span className="toolopts__sep" />
        {font}
      </>
    );
  } else if (tool === 'arrow') {
    controls = <Swatches label="Color de la flecha" colors={INK_COLORS} value={style.arrowColor} onChange={(v) => setStyle({ arrowColor: v })} />;
  } else if (tool === 'pen' || tool === 'highlighter') {
    const pen = tool === 'pen';
    const widths = pen ? PEN_WIDTHS : HIGHLIGHTER_WIDTHS;
    const width = pen ? style.penWidth : style.highlighterWidth;
    controls = (
      <>
        <Swatches
          label="Color"
          colors={pen ? INK_COLORS : HIGHLIGHTER_COLORS}
          value={pen ? style.penColor : style.highlighterColor}
          onChange={(v) => setStyle(pen ? { penColor: v } : { highlighterColor: v })}
        />
        <span className="toolopts__sep" />
        <div className="toolopts__widths" role="radiogroup" aria-label="Grosor">
          {widths.map((w) => (
            <button
              key={w}
              type="button"
              role="radio"
              aria-checked={w === width}
              aria-label={`Grosor ${w}`}
              className="toolopts__width"
              onClick={() => setStyle(pen ? { penWidth: w } : { highlighterWidth: w })}
            >
              <span style={{ width: Math.min(22, w), height: Math.min(22, w) }} />
            </button>
          ))}
        </div>
      </>
    );
  }

  return (
    <div className="toolopts" role="toolbar" aria-label="Opciones de la herramienta">
      {controls && <div className="toolopts__controls">{controls}</div>}
      <span className="toolopts__hint">{hint}</span>
    </div>
  );
}
