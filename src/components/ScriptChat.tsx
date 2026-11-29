"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Choice, Line, Script } from "@/lib/script-types";
import { canSpeak, speak, stopSpeaking } from "@/lib/speech";
import { canListen, listen, type Listener } from "@/lib/listen";
import { matchChoice } from "@/lib/match";

type Bubble = { who: "bubbles" | "me"; line: Line; spoken?: boolean };

// 두 번 못 알아들으면 보기를 눌러서 넘어갈 수 있게 해요.
const MAX_TRIES = 2;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function ScriptChat({
  script,
  name,
  onExit,
}: {
  script: Script;
  name: string;
  onExit: () => void;
}) {
  const fill = useCallback(
    (line: Line): Line => ({
      en: line.en.replaceAll("{name}", name),
      ko: line.ko?.replaceAll("{name}", name),
    }),
    [name],
  );

  const [log, setLog] = useState<Bubble[]>([]);
  const [step, setStep] = useState(0);
  const [stars, setStars] = useState(0);
  const [busy, setBusy] = useState(true);
  const [done, setDone] = useState(false);
  const [showKo, setShowKo] = useState(true);
  const [sound, setSound] = useState(true);
  // 말하기 모드: 마이크로 대답. 음성 인식이 안 되는 브라우저는 보기 누르기 모드.
  const [micSupported] = useState(() => canListen());
  const [speakMode, setSpeakMode] = useState(micSupported);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [feedback, setFeedback] = useState("");
  const [tries, setTries] = useState(0);
  const [spokenCount, setSpokenCount] = useState(0);
  const listenerRef = useRef<Listener | null>(null);
  const soundRef = useRef(true);
  const alive = useRef(true);
  const bottomRef = useRef<HTMLDivElement>(null);

  const say = useCallback(async (who: Bubble["who"], line: Line, spoken = false) => {
    if (!alive.current) return;
    setLog((l) => [...l, { who, line, spoken }]);
    if (soundRef.current) await speak(line.en, who === "me" ? 0.8 : 0.85);
    else await wait(500);
  }, []);

  // 처음 시작할 때 Bubbles 의 첫 마디
  useEffect(() => {
    alive.current = true;
    (async () => {
      await say("bubbles", fill(script.steps[0].bubbles));
      if (alive.current) setBusy(false);
    })();
    return () => {
      alive.current = false;
      stopSpeaking();
      listenerRef.current?.stop();
    };
  }, [script, fill, say]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [log, busy]);

  async function choose(choice: Choice, how: "spoken" | "tapped" | "skipped") {
    if (busy) return;
    setBusy(true);
    setTries(0);
    setFeedback("");
    setInterim("");
    // 말해서 맞히면 별, 보기를 누르는 모드에서도 별 (마이크 없는 기기 배려). 건너뛰면 별 없음.
    if (how !== "skipped") setStars((s) => s + 1);
    if (how === "spoken") setSpokenCount((n) => n + 1);
    await say("me", fill(choice.say), how === "spoken");
    if (choice.reply) await say("bubbles", fill(choice.reply));

    const next = step + 1;
    if (next < script.steps.length) {
      await wait(300);
      await say("bubbles", fill(script.steps[next].bubbles));
      setStep(next);
      if (alive.current) setBusy(false);
    } else {
      await say("bubbles", fill(script.end));
      if (alive.current) setDone(true);
    }
  }

  async function startListening() {
    if (busy || listening) return;
    stopSpeaking();
    setFeedback("");
    setInterim("");
    setListening(true);
    const l = listen((t) => setInterim(t));
    listenerRef.current = l;
    const res = await l.result;
    listenerRef.current = null;
    if (!alive.current) return;
    setListening(false);
    setInterim("");

    if (!res.ok) {
      if (res.reason === "denied") {
        setFeedback("마이크를 쓸 수 없어요. 브라우저 설정에서 마이크를 허용해 주세요. 지금은 보기를 눌러서 할게요.");
        setSpeakMode(false);
      } else {
        setFeedback("잘 안 들렸어요. 🎤 를 누르고 크게 말해 볼까요?");
      }
      return;
    }

    const m = matchChoice(res.heard, choices.map((c) => fill(c.say).en));
    if (m) {
      if (m.exact) setFeedback("");
      await choose(choices[m.index], "spoken");
    } else {
      const n = tries + 1;
      setTries(n);
      setFeedback(
        n >= MAX_TRIES
          ? `"${res.heard[0]}" 라고 들렸어요. 괜찮아요! 보기를 눌러서 넘어가도 돼요.`
          : `"${res.heard[0]}" 라고 들렸어요. 보기 문장을 다시 말해 볼까요?`,
      );
    }
  }

  function toggleSound() {
    soundRef.current = !soundRef.current;
    setSound(soundRef.current);
    if (!soundRef.current) stopSpeaking();
  }

  const choices = script.steps[step].choices;

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4">
      <header className="flex items-center justify-between gap-2 py-4">
        <button onClick={onExit} className="text-sm text-zinc-500">
          ← 처음으로
        </button>
        <span className="text-sm font-semibold">
          {script.emoji} {script.title} · ⭐ {stars}
        </span>
        <div className="flex gap-1">
          <button
            onClick={() => setShowKo(!showKo)}
            className="rounded-lg border border-zinc-300 px-2 py-1 text-xs dark:border-zinc-700"
            aria-pressed={showKo}
          >
            {showKo ? "한글 끄기" : "한글 켜기"}
          </button>
          {micSupported && (
            <button
              onClick={() => {
                listenerRef.current?.stop();
                setSpeakMode(!speakMode);
                setFeedback("");
                setTries(0);
              }}
              className="rounded-lg border border-zinc-300 px-2 py-1 text-xs dark:border-zinc-700"
              aria-label={speakMode ? "누르기 모드로 바꾸기" : "말하기 모드로 바꾸기"}
            >
              {speakMode ? "🎤" : "👆"}
            </button>
          )}
          {canSpeak() && (
            <button
              onClick={toggleSound}
              className="rounded-lg border border-zinc-300 px-2 py-1 text-xs dark:border-zinc-700"
              aria-label={sound ? "소리 끄기" : "소리 켜기"}
            >
              {sound ? "🔊" : "🔇"}
            </button>
          )}
        </div>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto pb-4">
        {log.map((b, i) => (
          <div key={i} className={`flex ${b.who === "me" ? "justify-end" : "justify-start"}`}>
            <button
              onClick={() => speak(b.line.en)}
              className={`max-w-[85%] rounded-2xl px-4 py-3 text-left ${
                b.who === "me"
                  ? "bg-sky-500 text-white"
                  : "bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100"
              }`}
              title="눌러서 다시 듣기"
            >
              <div className="text-xl leading-snug">
                {b.who === "bubbles" && <span className="mr-1">🫧</span>}
                {b.spoken && <span className="mr-1">🎤</span>}
                {b.line.en}
              </div>
              {showKo && b.line.ko && (
                <div className={`mt-1 text-sm ${b.who === "me" ? "text-sky-100" : "text-zinc-500"}`}>
                  {b.line.ko}
                </div>
              )}
            </button>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      <div className="sticky bottom-0 bg-background pb-4 pt-2">
        {done ? (
          <div className="rounded-2xl bg-amber-50 p-5 text-center dark:bg-amber-950">
            <div className="text-4xl">{"⭐".repeat(Math.min(stars, 5))}</div>
            <div className="mt-2 text-lg font-bold">별 {stars}개를 모았어요!</div>
            {spokenCount > 0 && (
              <div className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">🎤 영어로 {spokenCount}번 말했어요!</div>
            )}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  stopSpeaking();
                  setLog([]);
                  setStep(0);
                  setStars(0);
                  setSpokenCount(0);
                  setTries(0);
                  setFeedback("");
                  setDone(false);
                  setBusy(true);
                  (async () => {
                    await say("bubbles", fill(script.steps[0].bubbles));
                    if (alive.current) setBusy(false);
                  })();
                }}
                className="rounded-xl border border-amber-400 py-3 font-bold"
              >
                한 번 더 🔁
              </button>
              <button onClick={onExit} className="rounded-xl bg-sky-500 py-3 font-bold text-white">
                다른 주제 🎈
              </button>
            </div>
          </div>
        ) : (
          <>
            {feedback && (
              <p className="mb-2 rounded-xl bg-amber-50 px-3 py-2 text-center text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200">
                {feedback}
              </p>
            )}
            <p className="mb-2 text-center text-sm text-zinc-500">
              {busy
                ? "🫧 듣고 있어요…"
                : listening
                  ? interim
                    ? `🎤 "${interim}"`
                    : "🎤 말해 보세요! 다 말하면 버튼을 한 번 더 눌러요"
                  : speakMode
                    ? "🎤 를 누르고 보기 중 하나를 영어로 말해 보세요!"
                    : "골라서 소리 내어 말해 보세요!"}
            </p>
            <div className="space-y-2">
              {choices.map((c, i) => {
                const canTap = !speakMode || tries >= MAX_TRIES;
                return (
                  <button
                    key={`${step}-${i}`}
                    onClick={() => {
                      if (canTap) choose(c, speakMode ? "skipped" : "tapped");
                      else speak(fill(c.say).en, 0.8);
                    }}
                    disabled={busy || listening}
                    className="flex w-full items-center gap-3 rounded-2xl border-2 border-sky-400 bg-white px-4 py-3 text-left transition active:scale-[0.98] disabled:opacity-40 dark:bg-zinc-900"
                  >
                    <div className="flex-1">
                      <div className="text-xl font-semibold">{fill(c.say).en}</div>
                      {showKo && c.say.ko && <div className="mt-0.5 text-sm text-zinc-500">{c.say.ko}</div>}
                    </div>
                    {!canTap && <span className="text-lg text-zinc-400" aria-hidden>🔈</span>}
                  </button>
                );
              })}
            </div>
            {speakMode && (
              <div className="mt-3 flex flex-col items-center">
                <button
                  onClick={() => (listening ? listenerRef.current?.stop() : startListening())}
                  disabled={busy}
                  aria-label={listening ? "말하기 끝내기" : "말하기 시작"}
                  className={`flex h-20 w-20 items-center justify-center rounded-full text-4xl text-white shadow-lg transition disabled:opacity-40 ${
                    listening ? "animate-pulse bg-rose-500" : "bg-sky-500 active:scale-95"
                  }`}
                >
                  {listening ? "⏹" : "🎤"}
                </button>
                {tries < MAX_TRIES && !listening && !busy && (
                  <p className="mt-1 text-xs text-zinc-400">보기를 누르면 발음을 들을 수 있어요</p>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
