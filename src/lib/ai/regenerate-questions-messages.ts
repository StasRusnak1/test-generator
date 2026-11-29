import type { Difficulty, Question, QuestionType } from "@/types/test";
import {
  resolvePromptLimits,
  selectPromptExcerpt,
  TEST_GENERATION_SYSTEM_PROMPT,
} from "@/lib/ai/test-generation-messages";

export const REGENERATE_SYSTEM_PROMPT = `${TEST_GENERATION_SYSTEM_PROMPT}

Зараз ти повертаєш лише один JSON-об'єкт виду {"questions":[...]} без інших ключів на верхньому рівні.`;

const COMPACT_TEXT = 480;

function compactQuestion(q: Question, indexOneBased: number) {
  const text =
    q.text.length > COMPACT_TEXT
      ? `${q.text.slice(0, COMPACT_TEXT)}…`
      : q.text;
  return {
    index: indexOneBased,
    type: q.type,
    text,
    options: q.options,
    correctAnswers: q.correctAnswers,
    explanation:
      q.explanation && q.explanation.length > 220
        ? `${q.explanation.slice(0, 220)}…`
        : q.explanation ?? "",
  };
}

export function buildRegenerateQuestionsUserMessage(input: {
  topic: string;
  description: string;
  difficulty: Difficulty;
  questionTypes: QuestionType[];
  sortedIndices0: number[];
  allQuestions: Question[];
  documentText?: string;
}): string {
  const types = input.questionTypes.join(", ");
  const indices1 = input.sortedIndices0.map((i) => i + 1).join(", ");
  const compactAll = input.allQuestions.map((q, i) =>
    compactQuestion(q, i + 1),
  );
  let questionsJson = JSON.stringify(compactAll, null, 0);
  if (questionsJson.length > 28_000) {
    questionsJson = `${questionsJson.slice(0, 28_000)}\n[…обрізано через ліміт промпту]`;
  }

  const excerpt = selectPromptExcerpt(
    input.documentText,
    resolvePromptLimits().excerptMaxChars,
  );
  let docBlock = "";
  if (excerpt) {
    const slice = excerpt.text;
    docBlock = `

Контекст з документа (уривок; не копіюй довгі цитати в питання):
---
${slice}
---
`;
  }

  const n = input.sortedIndices0.length;

  return `Перегенеруй лише обрані питання тесту українською.

Обрані номери питань (1-based, як у списку нижче): ${indices1}.
Поверни JSON-об'єкт з ОДНИМ ключем "questions" — масив рівно з ${n} елементів у порядку зростання цих номерів (перший елемент масиву відповідає найменшому номеру з обраних).

Загальні параметри:
- Тема: ${input.topic}
- Складність: ${input.difficulty}
- Дозволені типи питань (поле type лише з цих значень): ${types}
- Додаткові вимоги викладача: ${input.description.trim() || "не вказано"}

Поточний тест (усі питання, JSON; перегенеруй лише вказані номери):
${questionsJson}
${docBlock}

Структура кожного елемента в "questions":
- "id": новий унікальний рядок, наприклад "q_regen_1"
- "type": один з ${types}
- "text": нове формулювання
- "options": як у правилах для відповідного type
- "correctAnswers": як у правилах
- "explanation": коротке пояснення українською

Не додавай інші ключі на верхньому рівні, крім "questions".`;
}
