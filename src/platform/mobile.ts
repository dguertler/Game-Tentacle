/**
 * Unterdrückt Browser-Gesten, die das Spiel stören würden.
 * CSS (touch-action / overscroll-behavior) erledigt das meiste; das hier ist die
 * Absicherung für iOS Safari, das overscroll-behavior nicht zuverlässig beachtet.
 */
export function lockMobileGestures(gameSurface: HTMLElement): void {
  const opts: AddEventListenerOptions = { passive: false };

  // Scrollen / Pull-to-Refresh: Jede Touch-Bewegung außerhalb von Buttons blocken.
  document.addEventListener(
    'touchmove',
    (e) => {
      // Overlays (Levelauswahl) dürfen auf kleinen Bildschirmen scrollen.
      const target = e.target as Element | null;
      if (target?.closest?.('.overlay')) return;
      if (e.cancelable) e.preventDefault();
    },
    opts,
  );

  // iOS-Pinch-Zoom (nicht standardisierte gesture*-Events von Safari).
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(type, (e) => e.preventDefault(), opts);
  }

  // Doppeltipp-Zoom und Kontextmenü (langes Drücken) auf dem Spielfeld.
  gameSurface.addEventListener('dblclick', (e) => e.preventDefault(), opts);
  gameSurface.addEventListener('contextmenu', (e) => e.preventDefault(), opts);
}

/** Misst die Safe-Area unten (Home-Indikator) über ein unsichtbares Hilfselement. */
export function measureSafeAreaBottom(): number {
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;left:0;bottom:0;width:0;height:0;visibility:hidden;padding-bottom:env(safe-area-inset-bottom);';
  document.body.appendChild(probe);
  const value = parseFloat(getComputedStyle(probe).paddingBottom) || 0;
  probe.remove();
  return value;
}
