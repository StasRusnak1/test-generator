import { describe, expect, it } from "vitest";
import {
  analyzableQuestions,
  representQuestion,
} from "@/lib/quality/text/question-representation";
import {
  STOPWORDS_UK_V1,
  STOPWORDS_UK_V1_ID,
  STOPWORDS_UK_V1_SOURCE,
} from "@/lib/quality/text/stopwords-uk-v1";
import {
  contentTokens,
  getStopwords,
  normalizeForTokens,
  tokenize,
} from "@/lib/quality/text/tokenize";
import { sha256 } from "@/lib/utils/hash";

describe("stopwords-uk@1", () => {
  it("is a verbatim copy of the pinned upstream file", () => {
    expect(STOPWORDS_UK_V1_ID).toBe("stopwords-uk@1");
    expect(STOPWORDS_UK_V1_SOURCE.commit).toBe("83b24b92ff9f8af0bbad349522c783f9d5a28b88");
    expect(sha256(STOPWORDS_UK_V1.join("\n"))).toBe(STOPWORDS_UK_V1_SOURCE.sha256);
    expect(STOPWORDS_UK_V1).toHaveLength(73);
  });

  it("is normalized only at use time with the tokenizer rules", () => {
    const set = getStopwords();
    expect(set.size).toBe(73);
    for (const word of STOPWORDS_UK_V1) {
      expect(set.has(normalizeForTokens(word))).toBe(true);
    }
  });
});

describe("unicode-word@1 tokenizer", () => {
  it("lowercases with Ukrainian rules and splits on punctuation and hyphens", () => {
    expect(tokenize("Київська Русь — держава Х-ХІІ ст., 988 р.!")).toEqual([
      "київська", "русь", "держава", "х", "хіі", "ст", "988", "р",
    ]);
  });

  it("applies NFC so decomposed letters form one token", () => {
    const decomposed = "Київ й".normalize("NFD");
    expect(decomposed).not.toBe("Київ й");
    expect(tokenize(decomposed)).toEqual(["київ", "й"]);
  });

  it.each(["м'ята", "м’ята", "мʼята", "м‘ята", "м`ята", "М’ЯТА"])(
    "unifies apostrophe variants: %s",
    (word) => {
      expect(tokenize(word)).toEqual(["м'ята"]);
    },
  );

  it("does not join words across a dangling apostrophe", () => {
    expect(tokenize("'слово' ' інше")).toEqual(["слово", "інше"]);
  });

  it("content tokens drop stopwords", () => {
    expect(contentTokens("Що це за держава, яка була від Карпат до Дону?")).toEqual([
      "за", "держава", "яка", "карпат", "дону",
    ]);
  });
});

describe("question_text@1", () => {
  it("trims and collapses whitespace", () => {
    expect(representQuestion({ text: "  Коли   була\nзаснована  Січ?  " })).toBe(
      "Коли була заснована Січ?",
    );
  });

  it.each([null, "текст", ["текст"], {}, { text: 5 }, { text: "   " }])(
    "returns null for non-analyzable item %j",
    (item) => {
      expect(representQuestion(item)).toBeNull();
    },
  );

  it("uses only the requested N positions and keeps original indices (D27)", () => {
    const items = [{ text: "Перше?" }, { text: " " }, { text: "Третє?" }, { text: "Зайве?" }];
    expect(analyzableQuestions(items, 3)).toEqual([
      { index: 0, text: "Перше?" },
      { index: 2, text: "Третє?" },
    ]);
    expect(analyzableQuestions("not an array", 3)).toEqual([]);
  });
});
