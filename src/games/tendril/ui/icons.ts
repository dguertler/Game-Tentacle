/**
 * Eigene SVG-Symbole statt Emoji: Emoji sehen auf jedem System anders aus (und auf manchen bunt,
 * auf anderen schwarz). Texte behalten ihre Zeichen (⚔, 🔥, ✦ …); `richText` ersetzt sie beim
 * Anzeigen durch Symbole im gleichen Strichstil. Das Zeichen bleibt unsichtbar im Text stehen,
 * damit Vorlesen, Suchen und Tests unverändert funktionieren.
 */

const S = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
const F = 'fill="currentColor" stroke="none"';

export const GLYPHS = {
  '⚖': { name: 'balance', svg: `<g ${S}><path d="M12 4v15M8 20h8M5 7h14"/><path d="M5 7l-3 6h6zM19 7l-3 6h6z"/></g>` },
  '🌱': { name: 'sprout', svg: `<g ${S}><path d="M12 21v-8"/><path d="M12 13C12 9 9 7 4 7c0 4 3 6 8 6zM12 11c0-3 2.5-6 7-6 0 4-2.5 6-7 6z"/></g>` },
  '⚔': { name: 'swords', svg: `<g ${S}><path d="M4 4l11 11M20 4L9 15M4 4h3M4 4v3M20 4h-3M20 4v3M13 17l4-4M11 17l-4-4M16 16l3 3M8 16l-3 3"/></g>` },
  '🛡': { name: 'shield', svg: `<g ${S}><path d="M12 3l8 3v6c0 4.6-3.3 7.9-8 9-4.7-1.1-8-4.4-8-9V6z"/></g>` },
  '✂': { name: 'scissors', svg: `<g ${S}><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.5 7.8L20 19M8.5 16.2L20 5"/></g>` },
  '🔥': { name: 'flame', svg: `<path ${F} d="M12 22c-4.2 0-7-2.9-7-6.8 0-3.1 2-5.4 3.6-7.2.4 1.6 1.2 2.8 2.4 3.5C11 7.6 12.6 4.6 15 2c.3 3.4 4 6.4 4 12 0 4.6-3 8-7 8z"/>` },
  '🎲': { name: 'dice', svg: `<g ${S}><rect x="4" y="4" width="16" height="16" rx="4"/></g><g ${F}><circle cx="9" cy="9" r="1.5"/><circle cx="15" cy="15" r="1.5"/><circle cx="15" cy="9" r="1.5"/><circle cx="9" cy="15" r="1.5"/></g>` },
  '📺': { name: 'video', svg: `<g ${S}><rect x="3" y="6" width="18" height="13" rx="3"/><path d="M9 2.5L12 6l3-3.5"/></g><path ${F} d="M10 10l5 2.5-5 2.5z"/>` },
  '🔒': { name: 'lock', svg: `<g ${S}><rect x="5" y="11" width="14" height="10" rx="3"/><path d="M8 11V8a4 4 0 018 0v3"/></g>` },
  '⏳': { name: 'hourglass', svg: `<g ${S}><path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9"/></g>` },
  '◎': { name: 'target', svg: `<g ${S}><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/></g>` },
  '◉': { name: 'core', svg: `<g ${S}><circle cx="12" cy="12" r="8"/></g><circle ${F} cx="12" cy="12" r="4"/>` },
  '✦': { name: 'spore', svg: `<path ${F} d="M12 2c.8 5.4 4.6 9.2 10 10-5.4.8-9.2 4.6-10 10-.8-5.4-4.6-9.2-10-10 5.4-.8 9.2-4.6 10-10z"/>` },
} as const;

type Glyph = keyof typeof GLYPHS;

const PATTERN = new RegExp(`(${Object.keys(GLYPHS).join('|')})\\uFE0F?`, 'u');

/** Ein Symbol als Element; `alt` bleibt als unsichtbarer Text erhalten. */
export function glyphIcon(glyph: Glyph): HTMLElement {
  const { name, svg } = GLYPHS[glyph];
  const span = document.createElement('span');
  span.className = `ico ico-${name}`;
  span.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${svg}</svg>`;
  const alt = document.createElement('span');
  alt.className = 'ico-alt';
  alt.textContent = glyph;
  span.append(alt);
  return span;
}

/** Setzt `text` als Inhalt von `node` und ersetzt bekannte Zeichen durch Symbole. */
export function richText(node: HTMLElement, text: string): void {
  if (!PATTERN.test(text)) {
    node.textContent = text;
    return;
  }
  node.textContent = '';
  for (const part of text.split(PATTERN)) {
    if (!part || part === '️') continue;
    if (part in GLYPHS) node.append(glyphIcon(part as Glyph));
    else node.append(part);
  }
}
