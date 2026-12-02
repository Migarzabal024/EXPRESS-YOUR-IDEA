import { describe, expect, it } from 'vitest';
import { clampOpacity, fillCss, inkOnFill } from './model';

describe('opacidad de notas y figuras', () => {
  it('limita la opacidad entre el mínimo y 1', () => {
    expect(clampOpacity(undefined)).toBe(1);
    expect(clampOpacity(1.5)).toBe(1);
    expect(clampOpacity(-1)).toBe(0);
    expect(clampOpacity(0.05, 0.2)).toBe(0.2);
    expect(clampOpacity('x')).toBe(1);
  });

  it('un relleno opaco queda igual; con menos opacidad deja ver lo de abajo', () => {
    expect(fillCss('#FF0000', 1)).toBe('#FF0000');
    expect(fillCss('#FF0000', 0.4)).toBe('color-mix(in srgb, #FF0000 40%, transparent)');
    expect(fillCss('none', 0.4)).toBe('transparent');
  });

  it('sobre una nota muy transparente el texto usa la tinta del tema', () => {
    expect(inkOnFill('#FFE58A', 1)).toBe('var(--note-ink)');
    expect(inkOnFill('#FFE58A', 0.3)).toBe('var(--ink)');
    expect(inkOnFill('#FFFFFF')).toBe('var(--ink)');
  });
});
