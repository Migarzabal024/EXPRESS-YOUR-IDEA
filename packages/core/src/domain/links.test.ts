import { describe, expect, it } from 'vitest';
import { linkLabel, normalizeWebUrl } from './links';

describe('hipervínculos', () => {
  it('acepta páginas web y completa https://', () => {
    expect(normalizeWebUrl('https://ejemplo.com/a?b=1')).toBe('https://ejemplo.com/a?b=1');
    expect(normalizeWebUrl('http://ejemplo.com')).toBe('http://ejemplo.com/');
    expect(normalizeWebUrl('  www.ejemplo.com/ruta ')).toBe('https://www.ejemplo.com/ruta');
    expect(normalizeWebUrl('ejemplo.com.ar')).toBe('https://ejemplo.com.ar/');
    expect(normalizeWebUrl('localhost:3000')).toBe('https://localhost:3000/');
  });

  it('rechaza todo lo que no sea una página web', () => {
    for (const bad of ['', 'hola', 'javascript:alert(1)', 'file:///C:/Windows/notepad.exe', 'mailto:a@b.com', 'ftp://x.com', 'https://usuario:clave@x.com', 'con espacios.com', 'data:text/html,hola']) {
      expect(normalizeWebUrl(bad), bad).toBeNull();
    }
    expect(normalizeWebUrl(`https://x.com/${'a'.repeat(3000)}`)).toBeNull();
  });

  it('muestra el sitio sin www', () => {
    expect(linkLabel('https://www.wikipedia.org/wiki/Idea')).toBe('wikipedia.org');
  });
});
