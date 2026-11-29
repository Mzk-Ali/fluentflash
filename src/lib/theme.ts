import type { TextSize } from '../db/db';

export type ThemeSetting = 'system' | 'light' | 'dark';

/** Couleur de la barre d'état / de l'interface système selon le thème. */
const THEME_COLOR = { light: '#f8fafc', dark: '#0b1120' } as const;

/**
 * Applique le thème : classe .dark sur <html>, `color-scheme` (contrôles natifs)
 * et couleur de la barre système.
 */
export function applyTheme(setting: ThemeSetting): () => void {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const update = () => {
    const dark = setting === 'dark' || (setting === 'system' && media.matches);
    const root = document.documentElement;
    root.classList.toggle('dark', dark);
    root.style.colorScheme = dark ? 'dark' : 'light';
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    meta.content = dark ? THEME_COLOR.dark : THEME_COLOR.light;
  };
  update();
  if (setting !== 'system') return () => {};
  media.addEventListener('change', update);
  return () => media.removeEventListener('change', update);
}

/** Taille de base du texte (toute l'interface est en rem et suit). */
export const TEXT_SIZE_PERCENT: Record<Exclude<TextSize, 'auto'>, string> = {
  normal: '100%',
  large: '112.5%',
  xlarge: '125%',
};

/**
 * Taille du texte. « auto » : police système d'iOS (`-apple-system-body`), qui
 * suit le réglage Taille du texte / Dynamic Type ; ailleurs, 100 %.
 */
export function applyTextSize(size: TextSize): void {
  const root = document.documentElement;
  root.classList.toggle('dynamic-type', size === 'auto');
  root.style.fontSize = size === 'auto' ? '' : TEXT_SIZE_PERCENT[size];
}
