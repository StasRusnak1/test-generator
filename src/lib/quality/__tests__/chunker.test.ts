import { describe, expect, it } from "vitest";
import {
  chunkExcerpt,
  SENTENCE_GREEDY_V1,
  type Chunk,
} from "@/lib/quality/text/chunker";

/** Речення рівно заданої довжини: «РеченняN ааа…а.» */
function sentence(i: number, length: number): string {
  const head = `Речення${i} `;
  return head + "а".repeat(length - head.length - 1) + ".";
}

function expectReproducible(excerpt: string, chunks: Chunk[]) {
  chunks.forEach((c, i) => {
    expect(c.index).toBe(i);
    expect(c.text).toBe(excerpt.slice(c.start, c.end));
  });
}

describe("sentence-greedy@1", () => {
  it("default config matches the frozen parameters", () => {
    expect(SENTENCE_GREEDY_V1).toEqual({
      id: "sentence-greedy",
      version: 1,
      targetChars: 1000,
      overlapSentences: 1,
      maxSentenceChars: 2000,
      locale: "uk",
    });
  });

  it.each(["", "   \n\t "])("empty excerpt %j yields no chunks", (excerpt) => {
    expect(chunkExcerpt(excerpt)).toEqual([]);
  });

  it("excerpt shorter than targetChars yields one chunk without edge whitespace", () => {
    const excerpt = "  Перше речення. Друге речення?\n\nТретє!  ";
    const chunks = chunkExcerpt(excerpt);
    expect(chunks).toEqual([
      { index: 0, start: 2, end: 39, text: "Перше речення. Друге речення?\n\nТретє!" },
    ]);
    expectReproducible(excerpt, chunks);
  });

  it("greedy grouping with one-sentence overlap (300-char sentences)", () => {
    const sentences = Array.from({ length: 6 }, (_, i) => sentence(i + 1, 300));
    const excerpt = sentences.join(" ");
    const starts = sentences.map((_, i) => i * 301);
    const ends = starts.map((s) => s + 300);

    const chunks = chunkExcerpt(excerpt);
    expectReproducible(excerpt, chunks);
    // 300 + 300 ≤ 1000, 601 + 300 ≤ 1000, 902 + 300 > 1000 → три речення на чанк
    expect(chunks.map((c) => [c.start, c.end])).toEqual([
      [starts[0], ends[2]],
      [starts[2], ends[4]],
      [starts[4], ends[5]],
    ]);
  });

  it("each next chunk starts with the last sentence of the previous one", () => {
    const sentences = Array.from({ length: 9 }, (_, i) => sentence(i + 1, 180 + i * 37));
    const excerpt = sentences.join(" ");
    const chunks = chunkExcerpt(excerpt);
    expect(chunks.length).toBeGreaterThan(2);
    for (let k = 1; k < chunks.length; k++) {
      const prevLastSentence = sentences.find((s) => chunks[k - 1]!.text.endsWith(s))!;
      expect(chunks[k]!.text.startsWith(prevLastSentence)).toBe(true);
    }
    // усі речення покрито
    for (const s of sentences) {
      expect(chunks.some((c) => c.text.includes(s))).toBe(true);
    }
  });

  it("chunkLength + sentenceLength ≤ targetChars decides appending", () => {
    // 500 + 500 = 1000 ≤ 1000 → разом (проміжок 1001 символ)
    const excerpt = [sentence(1, 500), sentence(2, 500), sentence(3, 10)].join(" ");
    const chunks = chunkExcerpt(excerpt);
    expect(chunks).toHaveLength(2);
    expect(chunks[0]!.end - chunks[0]!.start).toBe(1001);
  });

  it("a sentence longer than targetChars still forms its own chunk", () => {
    const excerpt = [sentence(1, 100), sentence(2, 1500), sentence(3, 100)].join(" ");
    const chunks = chunkExcerpt(excerpt);
    expect(chunks.map((c) => c.end - c.start)).toEqual([100, 1601, 1601]);
    expectReproducible(excerpt, chunks);
  });

  it("splits a sentence longer than maxSentenceChars at the last whitespace before the limit", () => {
    const words = Array.from({ length: 800 }, (_, i) => `слово${i}`);
    const long = `${words.join(" ")}.`;
    const chunks = chunkExcerpt(long);
    expectReproducible(long, chunks);
    for (const c of chunks) {
      expect(c.end - c.start).toBeLessThanOrEqual(2000);
      expect(c.text).toBe(c.text.trim());
    }
    // розрізи лише на пробілах: склеювання шматків пробілом відновлює речення
    expect(chunks.map((c) => c.text).join(" ")).toBe(long);
  });

  it("C3: hard-cuts a long sentence without whitespace into non-overlapping fragment chunks", () => {
    const long = "а".repeat(4500);
    const chunks = chunkExcerpt(long);
    expect(chunks.map((c) => [c.start, c.end])).toEqual([
      [0, 2000],
      [2000, 4000],
      [4000, 4500],
    ]);
  });

  it("C3: fragments are neither overlapped nor carried; natural overlap resumes afterwards", () => {
    const before = [sentence(1, 300), sentence(2, 300)];
    // з великої літери, інакше Intl.Segmenter злиє його з попереднім реченням
    const long = "А" + "а".repeat(4099) + ".";
    const after = Array.from({ length: 4 }, (_, i) => sentence(10 + i, 400));
    const excerpt = [...before, long, ...after].join(" ");
    const longStart = excerpt.indexOf(long);
    const afterStarts = after.map((s) => excerpt.indexOf(s));

    const chunks = chunkExcerpt(excerpt);
    expectReproducible(excerpt, chunks);
    expect(chunks.map((c) => [c.start, c.end])).toEqual([
      // природні речення перед довгим — звичайний чанк, закритий перед фрагментами
      [0, 601],
      // фрагменти — окремі суміжні чанки без перекриття
      [longStart, longStart + 2000],
      [longStart + 2000, longStart + 4000],
      [longStart + 4000, longStart + 4101],
      // далі новий чанк без перенесеного фрагмента; перекриття між природними реченнями відновлюється
      [afterStarts[0], afterStarts[1]! + 400],
      [afterStarts[1], afterStarts[2]! + 400],
      [afterStarts[2], afterStarts[3]! + 400],
    ]);
  });

  it("a natural sentence between targetChars and maxSentenceChars keeps normal overlap", () => {
    const excerpt = [sentence(1, 1500), sentence(2, 100)].join(" ");
    expect(chunkExcerpt(excerpt).map((c) => [c.start, c.end])).toEqual([
      [0, 1500],
      [0, 1601],
    ]);
  });

  it("honours a custom configuration", () => {
    const excerpt = ["Один.", "Два.", "Три.", "Чотири."].join(" ");
    const chunks = chunkExcerpt(excerpt, { ...SENTENCE_GREEDY_V1, targetChars: 10 });
    expect(chunks.map((c) => c.text)).toEqual(["Один. Два.", "Два. Три.", "Три. Чотири."]);
  });
});
