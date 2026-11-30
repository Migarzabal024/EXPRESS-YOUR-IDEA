/**
 * Limpia el HTML del texto enriquecido. Solo se conserva el formato que ofrece la
 * app (negrita, cursiva, subrayado, resaltado y saltos de línea). Todo lo demás
 * (scripts, enlaces, estilos, imágenes pegadas) se descarta, aunque el archivo del
 * proyecto haya sido modificado fuera de la aplicación.
 */
const KEEP = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'BR', 'DIV', 'P', 'SPAN', 'MARK']);
const RENAME: Record<string, string> = { STRONG: 'b', EM: 'i', P: 'div' };

function cleanColor(value: string): string | null {
  const v = value.trim();
  return /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|transparent)$/i.test(v) ? v : null;
}

function cleanNode(node: Node, doc: Document): Node | null {
  if (node.nodeType === Node.TEXT_NODE) return doc.createTextNode(node.textContent ?? '');
  if (node.nodeType !== Node.ELEMENT_NODE) return null;
  const el = node as HTMLElement;
  const children = () => {
    const frag = doc.createDocumentFragment();
    el.childNodes.forEach((c) => {
      const cleaned = cleanNode(c, doc);
      if (cleaned) frag.appendChild(cleaned);
    });
    return frag;
  };
  if (!KEEP.has(el.tagName)) {
    // Etiquetas no permitidas: se conserva solo su texto (salvo scripts y estilos).
    if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'IMG', 'SVG', 'VIDEO', 'AUDIO'].includes(el.tagName)) return null;
    return children();
  }
  const out = doc.createElement(RENAME[el.tagName] ?? el.tagName.toLowerCase());
  if (el.tagName === 'SPAN' || el.tagName === 'MARK') {
    const bg = el.style.backgroundColor && cleanColor(el.style.backgroundColor);
    if (bg) out.style.backgroundColor = bg;
    if (el.tagName === 'SPAN' && !bg) return children();
  }
  out.appendChild(children());
  return out;
}

export function sanitizeHtml(html: string): string {
  if (!html) return '';
  const parsed = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const target = document.implementation.createHTMLDocument('');
  const wrapper = target.createElement('div');
  parsed.body.childNodes.forEach((n) => {
    const cleaned = cleanNode(n, target);
    if (cleaned) wrapper.appendChild(cleaned);
  });
  return wrapper.innerHTML;
}

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`).replace(/\n/g, '<br>');
}
