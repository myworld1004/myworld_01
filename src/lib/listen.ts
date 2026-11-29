// 브라우저 내장 음성 인식으로 아이가 말한 영어를 글자로 바꿔요.
// 크롬(안드로이드)과 사파리(아이폰)에서 동작해요. 안 되는 브라우저에서는 보기를 누르는 방식으로 돌아가요.

type RecognitionResultList = ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;

interface Recognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((e: { results: RecognitionResultList }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type RecognitionCtor = new () => Recognition;

function getCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function canListen(): boolean {
  return getCtor() !== null;
}

export type ListenResult =
  | { ok: true; heard: string[] }
  | { ok: false; reason: "no-speech" | "denied" | "error" };

export type Listener = { result: Promise<ListenResult>; stop: () => void };

/** 마이크를 켜고 한 문장을 들어요. stop() 을 부르면 지금까지 들은 걸로 끝내요. */
export function listen(onInterim?: (text: string) => void): Listener {
  const Ctor = getCtor();
  if (!Ctor) return { result: Promise.resolve({ ok: false, reason: "error" }), stop: () => {} };

  const rec = new Ctor();
  rec.lang = "en-US";
  rec.interimResults = true;
  rec.maxAlternatives = 5;
  rec.continuous = false;

  let heard: string[] = [];
  let failure: ListenResult | null = null;
  let finish: () => void = () => {};

  const result = new Promise<ListenResult>((resolve) => {
    let settled = false;
    finish = () => {
      if (settled) return;
      settled = true;
      resolve(heard.length ? { ok: true, heard } : (failure ?? { ok: false, reason: "no-speech" }));
    };
    rec.onresult = (e) => {
      const last = e.results[e.results.length - 1];
      const alts = Array.from({ length: last.length }, (_, i) => last[i].transcript.trim()).filter(Boolean);
      if (alts.length) {
        heard = alts;
        onInterim?.(alts[0]);
      }
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") failure = { ok: false, reason: "denied" };
      else if (e.error === "no-speech" || e.error === "aborted") failure = { ok: false, reason: "no-speech" };
      else failure = { ok: false, reason: "error" };
    };
    rec.onend = () => finish();
  });

  try {
    rec.start();
  } catch {
    return { result: Promise.resolve({ ok: false, reason: "error" }), stop: () => {} };
  }

  // 멈추라고 했는데 기기가 끝났다고 알려주지 않으면, 1.5초 뒤에 강제로 끝내요. (화면이 멈추지 않게)
  const stop = () => {
    try {
      rec.stop();
    } catch {}
    setTimeout(finish, 1500);
  };
  // 아무 말도 없으면 8초 뒤에 자동으로 끝내요.
  const timer = setTimeout(stop, 8000);
  result.finally(() => clearTimeout(timer));

  return { result, stop };
}
