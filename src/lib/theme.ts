export type ThemeSetting = 'system' | 'light' | 'dark';

/** Applique le thème en posant (ou retirant) la classe .dark sur <html>. */
export function applyTheme(setting: ThemeSetting): () => void {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const update = () => {
    const dark = setting === 'dark' || (setting === 'system' && media.matches);
    document.documentElement.classList.toggle('dark', dark);
  };
  update();
  if (setting !== 'system') return () => {};
  media.addEventListener('change', update);
  return () => media.removeEventListener('change', update);
}
