/**
 * Retour haptique.
 * - Android et autres : API Vibration.
 * - iOS (Safari n'a pas l'API Vibration) : depuis iOS 18, basculer un
 *   <input type="checkbox" switch> produit un léger « tic ». Cela ne fonctionne
 *   qu'en réponse à un geste de l'utilisateur.
 */

let iosSwitch: HTMLLabelElement | null = null;

function iosTick(): void {
  if (typeof document === 'undefined') return;
  if (!iosSwitch) {
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    label.appendChild(input);
    document.body.appendChild(label);
    iosSwitch = label;
  }
  iosSwitch.click();
}

export function haptic(kind: 'tap' | 'success' | 'error' | 'warning' = 'tap'): void {
  const patterns: Record<typeof kind, number | number[]> = {
    tap: 10,
    success: 20,
    error: [30, 40, 30],
    warning: 15,
  };
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate(patterns[kind]);
    return;
  }
  iosTick();
}
