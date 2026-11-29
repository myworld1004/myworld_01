// 아이가 말한 문장이 보기 중 어느 것과 맞는지 찾아요.
// 아이 발음은 정확하지 않을 수 있어서, 보기마다 "다른 보기와 구별되는 단어"가 들렸는지를 봐요.
// 예: "I like pizza" / "I like rice" → "pizza" 나 "rice" 가 들리면 정답으로 인정.

const CONTRACTIONS: Record<string, string> = {
  "i'm": "i am",
  "you're": "you are",
  "it's": "it is",
  "that's": "that is",
  "don't": "do not",
  "doesn't": "does not",
  "can't": "can not",
  "cannot": "can not",
  "isn't": "is not",
  "let's": "let us",
};

export function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9' ]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((w) => (CONTRACTIONS[w] ?? w).split(" "))
    .map((w) => w.replace(/'/g, "").replace(/(.{3,})s$/, "$1")); // apples → apple
}

const FILLER = new Set(["a", "an", "the", "uh", "um", "oh"]);

export type MatchResult = { index: number; exact: boolean } | null;

/** heard: 음성 인식 결과 후보들. choices: 보기 영어 문장들. */
export function matchChoice(heard: string[], choices: string[]): MatchResult {
  const choiceWords = choices.map((c) => words(c).filter((w) => !FILLER.has(w)));
  // 각 보기에만 있는 단어
  const unique = choiceWords.map((ws, i) =>
    ws.filter((w) => choiceWords.every((other, j) => j === i || !other.includes(w))),
  );

  let best: { index: number; score: number; exact: boolean } | null = null;
  let tie = false;

  for (const text of heard) {
    const said = new Set(words(text));
    choiceWords.forEach((ws, i) => {
      const key = unique[i].length ? unique[i] : ws;
      const keyHit = key.filter((w) => said.has(w)).length / key.length;
      if (keyHit === 0) return;
      const allHit = ws.filter((w) => said.has(w)).length / ws.length;
      const score = keyHit + allHit;
      const exact = allHit === 1;
      if (!best || score > best.score) {
        best = { index: i, score, exact };
        tie = false;
      } else if (score === best.score && i !== best.index) {
        tie = true;
      }
    });
  }

  if (!best || tie) return null;
  const { index, exact } = best as { index: number; score: number; exact: boolean };
  return { index, exact };
}
