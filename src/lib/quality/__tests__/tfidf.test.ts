import { describe, expect, it } from "vitest";
import {
  clamp01,
  crossSimilarity,
  pairwiseSimilarity,
  type PreparedSpace,
} from "@/lib/quality/similarity/similarity";
import {
  fitTfIdf,
  sparseCosine,
  tfidfBackend,
  transformTfIdf,
  type SparseVector,
} from "@/lib/quality/similarity/tfidf";

const CHUNKS = ["Кіт сидить на вікні.", "Кіт спить удома.", "Пес біжить полем."];

function norm(v: SparseVector): number {
  return Math.sqrt([...v.values()].reduce((s, w) => s + w * w, 0));
}

describe("tfidf@1 model", () => {
  it("idf(t) = ln((1 + m) / (1 + df)) + 1, fitted on chunks", () => {
    const model = fitTfIdf(CHUNKS);
    expect(model.documentCount).toBe(3);
    const idf = (t: string) => model.idf[model.vocabulary.get(t)!];
    expect(idf("кіт")).toBeCloseTo(Math.log(4 / 3) + 1, 12);
    expect(idf("сидить")).toBeCloseTo(Math.log(4 / 2) + 1, 12);
    // «на» відсутнє в stopwords-uk@1, а «це» — є і до словника не потрапляє
    expect(model.vocabulary.has("на")).toBe(true);
    expect(fitTfIdf(["Це кіт, що спить."]).vocabulary.has("це")).toBe(false);
  });

  it("weights are raw count × idf, L2-normalized", () => {
    const model = fitTfIdf(CHUNKS);
    const v = transformTfIdf(model, "кіт кіт сидить");
    const kit = 2 * (Math.log(4 / 3) + 1);
    const sydyt = Math.log(4 / 2) + 1;
    const length = Math.hypot(kit, sydyt);
    expect(v.get(model.vocabulary.get("кіт")!)).toBeCloseTo(kit / length, 12);
    expect(v.get(model.vocabulary.get("сидить")!)).toBeCloseTo(sydyt / length, 12);
    expect(norm(v)).toBeCloseTo(1, 12);
  });

  it("out-of-vocabulary tokens are ignored; all-OOV text is a zero vector", () => {
    const model = fitTfIdf(CHUNKS);
    const partial = transformTfIdf(model, "Кіт і дракон");
    expect([...partial.keys()]).toEqual([model.vocabulary.get("кіт")]);
    expect(norm(partial)).toBeCloseTo(1, 12);
    expect(transformTfIdf(model, "Дракон летить").size).toBe(0);
    expect(transformTfIdf(model, "що це").size).toBe(0); // лише стоп-слова
  });

  it("transforming questions does not change the fitted model", () => {
    const model = fitTfIdf(CHUNKS);
    const before = { vocab: [...model.vocabulary], idf: [...model.idf] };
    transformTfIdf(model, "Дракон летить над котом");
    expect([...model.vocabulary]).toEqual(before.vocab);
    expect([...model.idf]).toEqual(before.idf);
  });

  it("cosine is the dot product; zero vectors give 0", () => {
    const model = fitTfIdf(CHUNKS);
    const a = transformTfIdf(model, CHUNKS[0]!);
    expect(sparseCosine(a, a)).toBeCloseTo(1, 12);
    expect(sparseCosine(a, transformTfIdf(model, CHUNKS[2]!))).toBe(0);
    expect(sparseCosine(a, new Map())).toBe(0);
  });

  it("matching is case-, NFC- and apostrophe-insensitive", () => {
    const model = fitTfIdf(["М’ята росте в саду."]);
    const chunk = transformTfIdf(model, "М’ята росте в саду.");
    const question = transformTfIdf(model, "де росте м'ята".normalize("NFD"));
    expect(sparseCosine(chunk, question)).toBeGreaterThan(0.5);
  });
});

describe("tfidfBackend (SimilarityBackend)", () => {
  it("describes its versioned configuration", () => {
    expect(tfidfBackend.describe()).toEqual({
      backend: "tfidf",
      version: 1,
      stopwords: "stopwords-uk@1",
      tokenizer: "unicode-word@1",
    });
  });

  it("crossSimilarity reports raw and clamped values plus zero-vector queries", async () => {
    const space = await tfidfBackend.prepare(CHUNKS);
    const result = await crossSimilarity(space, ["Де сидить кіт?", "Дракон летить"], CHUNKS);
    expect(result.zeroQueries).toEqual([1]);
    expect(result.zeroReferences).toEqual([]);
    expect(result.matrix[1]!.every((p) => p.rawSimilarity === 0 && p.similarity01 === 0)).toBe(true);
    const best = result.matrix[0]!;
    expect(best[0]!.rawSimilarity).toBeGreaterThan(best[1]!.rawSimilarity);
    expect(best[2]!.rawSimilarity).toBe(0);
    for (const p of best) {
      expect(p.similarity01).toBe(clamp01(p.rawSimilarity));
    }
  });

  it("pairwiseSimilarity returns all i < j pairs", async () => {
    const space = await tfidfBackend.prepare(CHUNKS);
    const result = await pairwiseSimilarity(space, ["кіт сидить", "кіт спить", "дракон", "пес"]);
    expect(result.pairs.map(({ i, j }) => [i, j])).toEqual([
      [0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3],
    ]);
    expect(result.zeroVectors).toEqual([2]);
  });
});

describe("clamp01@1", () => {
  it.each([
    [-0.3, 0],
    [0, 0],
    [0.42, 0.42],
    [1, 1],
    [1.0000000000000002, 1],
  ])("clamp01(%d) = %d", (raw, expected) => {
    expect(clamp01(raw)).toBe(expected);
  });

  it("keeps the raw value next to the clamped one", async () => {
    const space: PreparedSpace<number> = {
      vectorize: async (texts) => texts.map((t) => Number(t)),
      cosine: (a, b) => a * b,
      isZero: (v) => v === 0,
    };
    const result = await crossSimilarity(space, ["-0.5", "1.2"], ["1"]);
    expect(result.matrix).toEqual([
      [{ rawSimilarity: -0.5, similarity01: 0 }],
      [{ rawSimilarity: 1.2, similarity01: 1 }],
    ]);
  });
});
