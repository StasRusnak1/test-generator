/** Сирі відповіді LLM для golden-тестів parseJsonFromLlmOutput. */

const OBJECT_JSON = JSON.stringify({
  title: "Друга світова війна",
  topic: "Друга світова війна",
  questions: [{ id: "q1", text: "Коли почалася війна?" }],
});

export type LlmOutputFixture = {
  id: string;
  description: string;
  text: string;
};

export const LLM_OUTPUT_FIXTURES: LlmOutputFixture[] = [
  {
    id: "P01",
    description: "clean JSON object",
    text: OBJECT_JSON,
  },
  {
    id: "P02",
    description: "JSON object with surrounding whitespace",
    text: `\n\n   ${OBJECT_JSON}  \n\t`,
  },
  {
    id: "P03",
    description: "```json fenced object",
    text: "```json\n" + OBJECT_JSON + "\n```",
  },
  {
    id: "P04",
    description: "``` fenced object without language tag",
    text: "```\n" + OBJECT_JSON + "\n```",
  },
  {
    id: "P05",
    description: "```JSON fenced object (uppercase tag)",
    text: "```JSON\n" + OBJECT_JSON + "\n```",
  },
  {
    id: "P06",
    description: "prose before and after the object",
    text: `Ось ваш тест:\n${OBJECT_JSON}\nУдачі!`,
  },
  {
    id: "P07",
    description: "fenced object followed by trailing prose",
    text: "```json\n" + OBJECT_JSON + "\n```\nСподіваюся, це допоможе.",
  },
  {
    id: "P08",
    description: "prose + fence with invalid JSON inside, valid object by braces",
    text: 'Відповідь: {"title": "Тест", "note": "```json {broken ```"}',
  },
  {
    id: "P09",
    description: "empty string",
    text: "",
  },
  {
    id: "P10",
    description: "whitespace only",
    text: "  \n\t  ",
  },
  {
    id: "P11",
    description: "text without JSON",
    text: "Вибачте, я не можу згенерувати цей тест.",
  },
  {
    id: "P12",
    description: "JSON truncated by max_tokens",
    text: OBJECT_JSON.slice(0, Math.floor(OBJECT_JSON.length / 2)),
  },
  {
    id: "P13",
    description: "two separate objects in one text",
    text: '{"a": 1}\nа також\n{"b": 2}',
  },
  {
    id: "P14",
    description: "top-level array",
    text: '[{"id": "q1"}, {"id": "q2"}]',
  },
  {
    id: "P15",
    description: "JSON string literal",
    text: '"просто рядок"',
  },
];
