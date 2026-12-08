/**
 * Erklärkarte für neue Objekte (Zellwand, Mitochondrium, Säure …). Solange sie offen ist, steht
 * das Spiel still; „Verstanden“ schließt sie. Mehrere neue Objekte erscheinen nacheinander.
 */
import { richText } from './icons';

export class IntroCard {
  readonly element: HTMLElement;
  private readonly kicker: HTMLElement;
  private readonly title: HTMLElement;
  private readonly text: HTMLElement;
  private readonly button: HTMLButtonElement;
  private onClose: (() => void) | null = null;

  constructor(parent: HTMLElement) {
    this.element = document.createElement('div');
    this.element.className = 'intro-backdrop';
    this.element.hidden = true;
    const card = document.createElement('div');
    card.className = 'intro-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', 'intro-title');
    this.kicker = document.createElement('span');
    this.kicker.className = 'intro-kicker';
    this.title = document.createElement('h2');
    this.title.id = 'intro-title';
    this.title.className = 'intro-title';
    this.text = document.createElement('p');
    this.text.className = 'intro-text';
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'btn primary intro-ok';
    this.button.textContent = 'Verstanden';
    this.button.addEventListener('click', () => this.close());
    card.append(this.kicker, this.title, this.text, this.button);
    this.element.append(card);
    parent.append(this.element);
  }

  get isOpen(): boolean {
    return !this.element.hidden;
  }

  open(title: string, text: string, kicker: string, onClose: () => void): void {
    this.kicker.textContent = kicker;
    this.title.textContent = title;
    richText(this.text, text);
    this.onClose = onClose;
    this.element.hidden = false;
    this.button.focus();
  }

  /** Schließt die Karte und ruft den Abschluss auf (nicht beim Abbruch über `dismiss`). */
  close(): void {
    if (!this.isOpen) return;
    this.element.hidden = true;
    const done = this.onClose;
    this.onClose = null;
    done?.();
  }

  /** Ohne Abschluss schließen (Match beendet, Menü geöffnet). */
  dismiss(): void {
    this.onClose = null;
    this.element.hidden = true;
  }
}
