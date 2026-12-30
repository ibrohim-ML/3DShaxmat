interface Recognition extends EventTarget {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  abort(): void;
}
interface ResultEvent extends Event {
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
}

export type VoiceError = 'blocked' | 'silence' | 'offline' | 'language';

const Service = (globalThis as Record<string, unknown>).SpeechRecognition ?? (globalThis as Record<string, unknown>).webkitSpeechRecognition;

/** One spoken command at a time, through the browser's own speech recognition. */
export class Voice {
  static readonly supported = typeof Service === 'function';
  private active: Recognition | null = null;

  constructor(private on: { state(listening: boolean): void; partial(text: string): void; heard(texts: string[]): void; error(kind: VoiceError): void }) {}

  toggle(lang: 'uz' | 'en'): void {
    if (this.active) return this.stop();
    const r = new (Service as new () => Recognition)();
    r.lang = lang === 'uz' ? 'uz-UZ' : 'en-US';
    r.interimResults = true;
    r.maxAlternatives = 5;
    r.addEventListener('result', (e) => {
      const result = (e as ResultEvent).results[0];
      const texts = Array.from(result, (a) => a.transcript);
      if (result.isFinal) this.on.heard(texts);
      else this.on.partial(texts[0]);
    });
    r.addEventListener('error', (e) => {
      const code = (e as Event & { error: string }).error;
      if (code === 'aborted') return;
      this.on.error(code === 'no-speech' ? 'silence' : code === 'language-not-supported' ? 'language' : code === 'network' ? 'offline' : 'blocked');
    });
    r.addEventListener('end', () => {
      if (this.active !== r) return;
      this.active = null;
      this.on.state(false);
    });
    this.active = r;
    this.on.state(true);
    r.start();
  }

  stop(): void {
    const r = this.active;
    this.active = null;
    if (!r) return;
    r.abort();
    this.on.state(false);
  }
}
