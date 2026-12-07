/**
 * Display-Schrift (Baloo 2, OFL) für Überschriften, Knöpfe, Zahlen und das Spielfeld.
 * Liegt im Bundle (keine Anfrage an fremde Server) und lädt nur den lateinischen Zeichensatz.
 * Bis sie geladen ist, wird die Systemschrift verwendet.
 */
import latin from '@fontsource-variable/baloo-2/files/baloo-2-latin-wght-normal.woff2?url';

export const DISPLAY_FAMILY = 'Tendril Display';
/** Für Canvas-Texte: Display-Schrift mit Systemschrift als Ersatz. */
export const DISPLAY_STACK = `'${DISPLAY_FAMILY}', system-ui, -apple-system, sans-serif`;

export function loadFonts(): Promise<void> {
  if (typeof FontFace === 'undefined' || !document.fonts) return Promise.resolve();
  const face = new FontFace(DISPLAY_FAMILY, `url(${latin}) format('woff2')`, { weight: '400 800', display: 'swap' });
  document.fonts.add(face);
  return face.load().then(
    () => undefined,
    () => undefined,
  );
}
