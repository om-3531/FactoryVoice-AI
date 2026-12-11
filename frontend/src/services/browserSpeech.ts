// The browser supplies this API only on some platforms; no SDK is required.
export type SpeechLanguage = 'en' | 'hi' | 'mr';
export const speechLocales: Record<SpeechLanguage, string> = { en: 'en-IN', hi: 'hi-IN', mr: 'mr-IN' };

type SpeechResult = { isFinal: boolean; 0: { transcript: string } };
type SpeechResultEvent = { resultIndex: number; results: ArrayLike<SpeechResult> };
type SpeechErrorEvent = { error: string };
export type BrowserRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
export type RecognitionConstructor = new () => BrowserRecognition;

export function browserSpeechConstructor(): RecognitionConstructor | undefined {
  const speechWindow = window as Window & {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
}

export function browserSpeechError(code: string): string {
  const messages: Record<string, string> = {
    'not-allowed': 'Microphone permission was denied. Allow access in the browser or type the report.',
    'service-not-allowed': 'The browser speech service is not allowed or unavailable.',
    'audio-capture': 'No usable microphone was found.',
    'network': 'The browser speech service could not connect to the network.',
    'no-speech': 'No speech was detected. Try again or type the report.',
    'language-not-supported': 'The browser speech service does not support this language on this device.',
    'aborted': 'Browser speech recognition was stopped.',
  };
  return messages[code] ?? 'Browser speech recognition failed. Try typing the report.';
}

export function createBrowserRecognition(
  Constructor: RecognitionConstructor,
  language: SpeechLanguage,
  handlers: { result: (text: string) => void; error: (message: string) => void; end: () => void },
): BrowserRecognition {
  const recognition = new Constructor();
  recognition.lang = speechLocales[language];
  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.onresult = (event) => {
    const finalText: string[] = [];
    for (let index = event.resultIndex; index < event.results.length; index++) {
      const result = event.results[index];
      if (result.isFinal) finalText.push(result[0].transcript);
    }
    const text = finalText.join(' ').trim();
    if (text) handlers.result(text);
  };
  recognition.onerror = (event) => handlers.error(browserSpeechError(event.error));
  recognition.onend = handlers.end;
  return recognition;
}
