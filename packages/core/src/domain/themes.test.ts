import { describe, expect, it } from 'vitest';
import { THEME_IDS, THEMES, resolveThemeId, themeInfo } from './themes';
import { UserSettingsSchema } from './settings';

describe('temas', () => {
  it('cada identificador tiene sus datos y un nombre único', () => {
    expect(THEMES.map((t) => t.id)).toEqual([...THEME_IDS]);
    expect(new Set(THEMES.map((t) => t.name)).size).toBe(THEMES.length);
  });

  it('«Igual que Windows» elige Papel o Noche según el sistema', () => {
    expect(resolveThemeId('system', false)).toBe('light');
    expect(resolveThemeId('system', true)).toBe('dark');
    expect(resolveThemeId('violeta', false)).toBe('violeta');
  });

  it('un tema desconocido vuelve a Papel', () => {
    expect(resolveThemeId('neon', true)).toBe('light');
    expect(themeInfo('plano').scheme).toBe('dark');
  });

  it('las preferencias aceptan los temas nuevos y siguen aceptando los anteriores', () => {
    const base = { defaultCanvasMode: 'infinite', autosaveEnabled: true, defaultGridEnabled: true, defaultStoragePath: 'C:/x' };
    for (const theme of ['system', 'light', 'dark', 'celeste', 'lava']) {
      expect(UserSettingsSchema.safeParse({ ...base, theme }).success).toBe(true);
    }
    expect(UserSettingsSchema.safeParse({ ...base, theme: 'neon' }).success).toBe(false);
  });
});
