/**
 * Hinweisleiste am unteren Rand: Tutorial-Schritte (mit „Überspringen“) und kurze Tipps.
 * Das Spielfeld rückt darüber, solange sie sichtbar ist (siehe main.ts).
 */
import { richText } from './icons';
export interface HintOptions {
  /** Zeigt „Überspringen“ und ruft das hier beim Antippen auf. */
  onSkip?(): void;
  /** Blendet sich nach so vielen Sekunden selbst aus (für Tipps). */
  seconds?: number;
}

export class HintBar {
  private readonly text: HTMLElement;
  private readonly skip: HTMLButtonElement;
  private onSkip: (() => void) | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(readonly element: HTMLElement) {
    this.text = element.querySelector('.hint-text') as HTMLElement;
    this.skip = element.querySelector('.hint-skip') as HTMLButtonElement;
    this.skip.addEventListener('click', () => this.onSkip?.());
  }

  get visible(): boolean {
    return !this.element.hidden;
  }

  get message(): string {
    return this.text.textContent ?? '';
  }

  show(text: string, options: HintOptions = {}): void {
    this.clearTimer();
    richText(this.text, text);
    this.onSkip = options.onSkip ?? null;
    this.skip.hidden = !options.onSkip;
    this.element.classList.toggle('is-tip', !options.onSkip);
    this.element.hidden = false;
    if (options.seconds) this.timer = setTimeout(() => this.hide(), options.seconds * 1000);
  }

  hide(): void {
    this.clearTimer();
    this.element.hidden = true;
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
