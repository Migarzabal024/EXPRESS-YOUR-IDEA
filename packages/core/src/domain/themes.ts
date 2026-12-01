/**
 * Temas de color de la aplicación. Datos puros: los usan la interfaz (menú y muestras) y el
 * proceso principal (color de la ventana al abrir). Los colores completos de cada tema están en
 * `packages/editor/src/styles/app.css`.
 *
 * Los identificadores `light` y `dark` se conservan por compatibilidad: son Papel y Noche.
 */
export const THEME_IDS = [
  'light',
  'dark',
  'pizarron',
  'plano',
  'celeste',
  'violeta',
  'vino',
  'atardecer',
  'marino',
  'mandarina',
  'lava',
] as const;

export type ThemeId = (typeof THEME_IDS)[number];

export interface ThemeInfo {
  id: ThemeId;
  name: string;
  description: string;
  scheme: 'light' | 'dark';
  /** Fondo del lienzo. */
  paper: string;
  /** Paneles y barras. */
  surface: string;
  /** Texto principal. */
  ink: string;
  /** Acento (resaltador). */
  marker: string;
}

export const THEMES: readonly ThemeInfo[] = [
  { id: 'light', name: 'Papel', description: 'Claro, con resaltador amarillo', scheme: 'light', paper: '#f3f5f8', surface: '#ffffff', ink: '#1d2433', marker: '#ffd84d' },
  { id: 'dark', name: 'Noche', description: 'Oscuro, para trabajar de noche', scheme: 'dark', paper: '#15181e', surface: '#1d2129', ink: '#e8ebf1', marker: '#ffd84d' },
  { id: 'pizarron', name: 'Pizarrón', description: 'Verde de aula y tinta color tiza', scheme: 'dark', paper: '#23382e', surface: '#1b2c24', ink: '#eef0e6', marker: '#f3e07a' },
  { id: 'plano', name: 'Plano', description: 'Azul de plano técnico', scheme: 'dark', paper: '#173a63', surface: '#122f52', ink: '#eaf2ff', marker: '#ffcf3f' },
  { id: 'celeste', name: 'Celeste', description: 'Claro, cielo suave y tinta marino', scheme: 'light', paper: '#e6f1fb', surface: '#f7fbff', ink: '#143559', marker: '#ffd84d' },
  { id: 'violeta', name: 'Violeta', description: 'Oscuro, con resaltador lavanda', scheme: 'dark', paper: '#211a33', surface: '#2a2140', ink: '#ece6f7', marker: '#d4b8ff' },
  { id: 'vino', name: 'Vino y cielo', description: 'Claro, celeste con tinta vino', scheme: 'light', paper: '#e7eff8', surface: '#f6f9fd', ink: '#351e28', marker: '#e7a7bd' },
  { id: 'atardecer', name: 'Atardecer', description: 'Pizarra azulada y caramelo', scheme: 'dark', paper: '#1d2b36', surface: '#243540', ink: '#ece3dc', marker: '#d9a878' },
  { id: 'marino', name: 'Rosa marino', description: 'Azul marino con acento rosa', scheme: 'dark', paper: '#131836', surface: '#1a2246', ink: '#f3e6e8', marker: '#db8384' },
  { id: 'mandarina', name: 'Mandarina', description: 'Basalto con acento mandarina', scheme: 'dark', paper: '#2f3133', surface: '#383b3e', ink: '#f2f2ee', marker: '#f5941e' },
  { id: 'lava', name: 'Lava', description: 'Negro lava, naranja y turquesa', scheme: 'dark', paper: '#2b2b2b', surface: '#353535', ink: '#f0efe9', marker: '#e86a45' },
];

export function themeInfo(id: ThemeId): ThemeInfo {
  return THEMES.find((t) => t.id === id) ?? THEMES[0]!;
}

/**
 * Tema que se ve en pantalla. «system» (Igual que Windows) elige Papel o Noche según el sistema;
 * un valor desconocido (por ejemplo, de una versión futura) vuelve a Papel.
 */
export function resolveThemeId(theme: string | undefined, systemDark: boolean): ThemeId {
  if (theme === 'system' || theme === undefined) return systemDark ? 'dark' : 'light';
  return (THEME_IDS as readonly string[]).includes(theme) ? (theme as ThemeId) : 'light';
}
