"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { aiGeneratedQuestionsToFormState } from "@/lib/ai/ai-draft-to-form-questions";
import { useSectionPresets } from "@/hooks/useSectionPresets";
import {
  mergeSectionOptionLists,
  uniqueSortedSectionsFromTests,
} from "@/lib/tests/test-section";
import type { GenerateTestRequest } from "@/lib/validations/ai-generate";
import { optionTokensToAnswerStrings } from "@/lib/test-option-index-tokens";
import type { RegenerateQuestionsRequest } from "@/lib/validations/ai-regenerate-questions";
import { QualityAnalysisSection } from "@/components/quality/QualityAnalysisSection";
import { OUTCOME_META } from "@/components/quality/quality-labels";
import type { GenerationOutcome } from "@/types/quality";
import {
  GenerationRequestError,
  createTest,
  generateTestFromFile,
  generateTestWithAi,
  getTests,
  previewDocumentText,
  regenerateSelectedQuestions,
} from "@/services/tests.service";
import type { AiDocumentPromptMeta } from "@/lib/ai/test-generation-messages";
import { unifiedTestNameFromFields } from "@/lib/tests/test-display-name";
import type {
  CreateTestPayload,
  Difficulty,
  Question,
  QuestionType,
  Test,
} from "@/types/test";
import { CreateQuestionFormCard } from "./CreateQuestionFormCard";
import {
  INITIAL_SECTION_FORM,
  resolveSectionForm,
  TestSectionFields,
  type SectionFormState,
} from "./TestSectionFields";

const DIFFICULTY_OPTIONS: { value: Difficulty; label: string }[] = [
  { value: "easy", label: "Легкий" },
  { value: "medium", label: "Середній" },
  { value: "hard", label: "Складний" },
];

const ACCEPTED_DOC_EXTENSIONS = [".pdf", ".docx", ".txt"] as const;

function isAcceptedDocFile(file: File): boolean {
  const name = file.name.trim().toLowerCase();
  return ACCEPTED_DOC_EXTENSIONS.some((ext) => name.endsWith(ext));
}

function draftQuestionsForRegenerateApi(
  draft: CreateTestPayload,
): RegenerateQuestionsRequest["questions"] {
  return draft.questions.map((q) => ({
    id: q.id,
    type: q.type,
    text: q.text,
    options: q.options,
    correctAnswers:
      q.type === "short_answer"
        ? q.correctAnswers.map((a) => a.trim())
        : optionTokensToAnswerStrings(q, q.correctAnswers),
    explanation: q.explanation ?? "",
  }));
}

const QUESTION_TYPE_OPTIONS: { value: QuestionType; label: string }[] = [
  { value: "single_choice", label: "Одиночний вибір" },
  { value: "multiple_choice", label: "Множинний вибір" },
  { value: "true_false", label: "Правда / Неправда" },
  { value: "short_answer", label: "Коротка відповідь" },
];

function createEmptyQuestion(index: number): Question {
  return {
    id: `q_${Date.now()}_${index}`,
    type: "single_choice",
    text: "",
    options: ["", "", "", ""],
    correctAnswers: [],
    explanation: "",
  };
}

function validateDraftQuestions(questions: Question[]): string {
  for (const question of questions) {
    if (!question.text.trim()) {
      return "У кожного питання має бути текст.";
    }

    if (question.type === "short_answer") {
      if (!question.correctAnswers[0]?.trim()) {
        return "Для питання з короткою відповіддю потрібно вказати правильну відповідь.";
      }
    } else {
      const nonEmptyOptions = question.options.filter((option) =>
        option.trim(),
      );

      if (nonEmptyOptions.length < 2) {
        return "Кожне тестове питання повинно мати щонайменше 2 варіанти відповіді.";
      }

      if (question.correctAnswers.length === 0) {
        return "Для кожного питання потрібно позначити правильну відповідь.";
      }

      const resolved = optionTokensToAnswerStrings(
        question,
        question.correctAnswers,
      ).map((s) => s.trim());

      if (resolved.length === 0 || resolved.some((s) => !s)) {
        return "Познач правильні відповіді серед варіантів із заповненим текстом.";
      }
    }
  }

  return "";
}

function buildApiPayloadFromDraft(
  draft: CreateTestPayload,
  sectionResolved: string,
): CreateTestPayload {
  const mergedTypes = [
    ...new Set([
      ...draft.questionTypes,
      ...draft.questions.map((q) => q.type),
    ]),
  ];

  return {
    ...draft,
    title: draft.title.trim(),
    topic: draft.topic.trim(),
    section: sectionResolved.trim(),
    description: (draft.description ?? "").trim(),
    difficulty: draft.difficulty,
    questionTypes: mergedTypes,
    questionCount: draft.questions.length,
    questions: draft.questions.map((question) => ({
      ...question,
      text: question.text.trim(),
      options: question.options.map((option) => option.trim()),
      correctAnswers:
        question.type === "short_answer"
          ? question.correctAnswers.map((a) => a.trim())
          : optionTokensToAnswerStrings(
              question,
              question.correctAnswers,
            ).map((a) => a.trim()),
      explanation: question.explanation?.trim() || "",
    })),
    sourceType: "ai",
  };
}

export function CreateAiTestPageContent() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [topic, setTopic] = useState("");
  const [description, setDescription] = useState("");
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [questionCount, setQuestionCount] = useState(5);
  const [questionTypes, setQuestionTypes] = useState<QuestionType[]>([
    "single_choice",
  ]);

  const [draft, setDraft] = useState<CreateTestPayload | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [filePreview, setFilePreview] = useState<{
    excerpt: string;
    excerptShownChars: number;
    totalChars: number;
  } | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [normalizedDocForRegen, setNormalizedDocForRegen] = useState<
    string | null
  >(null);
  const [generationMeta, setGenerationMeta] = useState<AiDocumentPromptMeta | null>(
    null,
  );
  const [generationRunId, setGenerationRunId] = useState<string | null>(null);
  /** Невдала генерація, збережена як запуск (напр. normalization_failed) */
  const [failedRun, setFailedRun] = useState<{
    id: string;
    outcome?: string;
  } | null>(null);
  const [regeneratingQuestionIndex, setRegeneratingQuestionIndex] = useState<
    number | null
  >(null);
  const [existingTests, setExistingTests] = useState<Test[]>([]);
  const [sectionForm, setSectionForm] =
    useState<SectionFormState>(INITIAL_SECTION_FORM);
  const { presets: sectionPresets } = useSectionPresets();

  useEffect(() => {
    async function load() {
      try {
        const data = await getTests();
        setExistingTests(data);
      } catch {
        setExistingTests([]);
      }
    }
    void load();
  }, []);

  const existingSections = useMemo(
    () =>
      mergeSectionOptionLists(
        uniqueSortedSectionsFromTests(existingTests),
        sectionPresets,
      ),
    [existingTests, sectionPresets],
  );

  const canGenerate = useMemo(() => {
    return (
      topic.trim().length > 0 &&
      questionTypes.length > 0 &&
      questionCount >= 1 &&
      questionCount <= 50
    );
  }, [topic, questionTypes, questionCount]);

  const canSaveDraft = useMemo(() => {
    if (!draft) {
      return false;
    }
    return Boolean(draft.topic.trim() || draft.title.trim());
  }, [draft]);

  const toggleQuestionType = (type: QuestionType) => {
    setQuestionTypes((prev) =>
      prev.includes(type)
        ? prev.filter((t) => t !== type)
        : [...prev, type],
    );
  };

  const toggleDraftQuestionType = (type: QuestionType) => {
    setDraft((d) => {
      if (!d) {
        return null;
      }
      const next = d.questionTypes.includes(type)
        ? d.questionTypes.filter((t) => t !== type)
        : [...d.questionTypes, type];
      return { ...d, questionTypes: next };
    });
  };

  const updateDraftQuestion = (questionIndex: number, updated: Question) => {
    setDraft((d) => {
      if (!d) {
        return null;
      }
      const questions = d.questions.map((q, i) =>
        i === questionIndex ? updated : q,
      );
      return { ...d, questions, questionCount: questions.length };
    });
  };

  const removeDraftQuestion = (questionIndex: number) => {
    setDraft((d) => {
      if (!d) {
        return null;
      }
      const questions = d.questions.filter((_, i) => i !== questionIndex);
      return { ...d, questions, questionCount: questions.length };
    });
  };

  const addDraftQuestion = () => {
    setDraft((d) => {
      if (!d) {
        return null;
      }
      const questions = [
        ...d.questions,
        createEmptyQuestion(d.questions.length),
      ];
      return { ...d, questions, questionCount: questions.length };
    });
  };

  const assignSourceFile = (file: File | undefined) => {
    if (!file) {
      return;
    }
    if (!isAcceptedDocFile(file)) {
      setError("Обери файл у форматі PDF, DOCX або TXT.");
      return;
    }
    setError("");
    setSourceFile(file);
    setFilePreview(null);
    setNormalizedDocForRegen(null);
  };

  const handleGenerateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canGenerate) {
      return;
    }
    setError("");
    setDraft(null);
    setGenerationMeta(null);
    setGenerationRunId(null);
    setFailedRun(null);

    try {
      setIsGenerating(true);
      if (sourceFile) {
        const fd = new FormData();
        fd.append("file", sourceFile);
        fd.append("topic", topic.trim());
        fd.append("description", description.trim());
        fd.append("difficulty", difficulty);
        fd.append("questionCount", String(questionCount));
        fd.append("questionTypes", JSON.stringify(questionTypes));
        const bundle = await generateTestFromFile(fd);
        setGenerationMeta(bundle.meta ?? null);
        setGenerationRunId(bundle.generationRunId ?? null);
        const named = unifiedTestNameFromFields(bundle.test);
        setDraft({
          ...bundle.test,
          ...named,
          questions: aiGeneratedQuestionsToFormState(bundle.test.questions),
        });
      } else {
        const body: GenerateTestRequest = {
          topic: topic.trim(),
          description: description.trim(),
          difficulty,
          questionCount,
          questionTypes,
        };
        const bundle = await generateTestWithAi(body);
        setGenerationMeta(bundle.meta ?? null);
        setGenerationRunId(bundle.generationRunId ?? null);
        const named = unifiedTestNameFromFields(bundle.test);
        setDraft({
          ...bundle.test,
          ...named,
          questions: aiGeneratedQuestionsToFormState(bundle.test.questions),
        });
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : sourceFile
            ? "Не вдалося згенерувати тест з файлу"
            : "Не вдалося згенерувати тест";
      setError(message);
      if (err instanceof GenerationRequestError && err.generationRunId) {
        setFailedRun({ id: err.generationRunId, outcome: err.outcome });
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const handlePreviewDocument = async () => {
    if (!sourceFile || !canGenerate) {
      return;
    }
    setError("");
    const fd = new FormData();
    fd.append("file", sourceFile);
    try {
      setIsPreviewLoading(true);
      const res = await previewDocumentText(fd);
      setFilePreview({
        excerpt: res.excerpt,
        excerptShownChars: res.excerptShownChars,
        totalChars: res.totalChars,
      });
      setNormalizedDocForRegen(res.normalizedTextForRegenerate ?? null);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Не вдалося отримати перегляд";
      setError(message);
      setFilePreview(null);
      setNormalizedDocForRegen(null);
    } finally {
      setIsPreviewLoading(false);
    }
  };

  const handleRegenerateQuestion = async (questionIndex: number) => {
    if (!draft) {
      return;
    }
    setError("");
    const indices = [questionIndex];

    const body: RegenerateQuestionsRequest = {
      topic: draft.topic.trim() || draft.title.trim() || topic.trim(),
      description: (draft.description ?? description).trim(),
      difficulty: draft.difficulty,
      questionTypes: [
        ...new Set([
          ...draft.questionTypes,
          ...indices.map((i) => draft.questions[i]!.type),
        ]),
      ] as QuestionType[],
      questionIndices: indices,
      questions: draftQuestionsForRegenerateApi(draft),
      ...(generationRunId ? { parentGenerationRunId: generationRunId } : {}),
      ...(normalizedDocForRegen
        ? { documentText: normalizedDocForRegen }
        : {}),
    };

    try {
      setRegeneratingQuestionIndex(questionIndex);
      const replaced = await regenerateSelectedQuestions(body);
      const idx = indices[0]!;
      const nextQ = replaced[0];
      if (!nextQ) {
        return;
      }
      setDraft((d) => {
        if (!d) {
          return null;
        }
        const questions = [...d.questions];
        questions[idx] = aiGeneratedQuestionsToFormState([nextQ])[0]!;
        return {
          ...d,
          questions,
          questionCount: questions.length,
        };
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Не вдалося перегенерувати питання";
      setError(message);
    } finally {
      setRegeneratingQuestionIndex(null);
    }
  };

  const handleSave = async () => {
    if (!draft) {
      return;
    }

    setError("");

    const qErr = validateDraftQuestions(draft.questions);
    if (qErr) {
      setError(qErr);
      return;
    }

    if (!canSaveDraft) {
      setError("Заповни тему тесту.");
      return;
    }

    if (sectionForm.mode === "new" && !sectionForm.newName.trim()) {
      setError("Введи назву нового розділу або обери інший режим розділу.");
      return;
    }
    if (
      sectionForm.mode === "existing" &&
      (!sectionForm.existingKey.trim() || existingSections.length === 0)
    ) {
      setError("Обери розділ зі списку або вкажи назву нового розділу.");
      return;
    }

    try {
      setIsSaving(true);
      const payload = buildApiPayloadFromDraft(
        draft,
        resolveSectionForm(sectionForm),
      );
      const created = await createTest(
        generationRunId ? { ...payload, generationRunId } : payload,
      );
      router.push(`/tests/${created._id}`);
      router.refresh();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Не вдалося зберегти тест";
      setError(message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 rounded-3xl bg-gradient-to-r from-violet-900 via-slate-900 to-slate-900 p-8 text-white shadow-xl">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                <Link
                  href="/tests"
                  className="cursor-pointer text-violet-200 transition hover:text-white">
                  ← Мої тести
                </Link>
                <Link
                  href="/tests/create"
                  className="cursor-pointer text-violet-200 transition hover:text-white">
                  Створити вручну
                </Link>
              </div>
              <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
                Створення тесту за допомогою ШІ
              </h1>
              <p className="mt-3 text-sm leading-6 text-violet-100/90 sm:text-base">
                Опиши тему та бажаний зміст або завантаж PDF / DOCX / TXT —
                модель згенерує тест.
              </p>
            </div>
          </div>
        </div>

        <form
          onSubmit={handleGenerateSubmit}
          className="space-y-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-xl font-semibold text-slate-900">
            Параметри генерації
          </h2>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="md:col-span-2">
              <label className="mb-2 block text-sm font-medium text-slate-700">
                Тема
              </label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-slate-900 focus:ring-4 focus:ring-slate-200"
                placeholder="Наприклад: Екологія та сталий розвиток"
              />
            </div>

            <div className="md:col-span-2 rounded-xl border border-slate-200 bg-slate-50/80 p-4">
              <TestSectionFields
                value={sectionForm}
                onChange={setSectionForm}
                existingSections={existingSections}
                disabled={isGenerating}
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-2 block text-sm font-medium text-slate-700">
                Опис / інструкція для ШІ (необов’язково)
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={6}
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-slate-900 focus:ring-4 focus:ring-slate-200"
                placeholder="Наприклад: акцент на визначеннях, два питання на застосування поняття…"
              />
              <p className="mt-1 text-xs text-slate-500">
                Можна залишити порожнім — тоді модель спирається переважно на тему
                та складність. Детальніший опис зазвичай дає кращий результат.
              </p>
            </div>

            <div className="md:col-span-2">
              <label className="mb-2 block text-sm font-medium text-slate-700">
                Документ для генерації (PDF, DOCX, TXT)
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                className="sr-only"
                onChange={(e) => {
                  assignSourceFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <div
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragEnter={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDraggingFile(true);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDraggingFile(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    setIsDraggingFile(false);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDraggingFile(false);
                  assignSourceFile(e.dataTransfer.files?.[0]);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`cursor-pointer rounded-2xl border-2 border-dashed px-5 py-8 text-center transition ${
                  isDraggingFile
                    ? "border-violet-600 bg-violet-50"
                    : "border-slate-300 bg-slate-50/60 hover:border-slate-400 hover:bg-slate-50"
                }`}>
                <p className="text-sm font-medium text-slate-800">
                  Перетягни файл сюди або натисни, щоб обрати
                </p>
                <p className="mt-2 text-xs text-slate-500">
                  До 12 МБ. Текст витягується без OCR; для PDF потрібен
                  «звичайний» текстовий шар.
                </p>
                {sourceFile ? (
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-sm">
                    <span className="font-medium text-slate-700">
                      {sourceFile.name}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSourceFile(null);
                        setFilePreview(null);
                        setNormalizedDocForRegen(null);
                      }}
                      className="cursor-pointer rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-100">
                      Прибрати файл
                    </button>
                  </div>
                ) : null}
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Якщо файл прикріплено, його текст піде в ШІ разом із темою та
                параметрами нижче; без файлу генерація лише за темою та описом.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handlePreviewDocument}
                  disabled={
                    !sourceFile ||
                    !canGenerate ||
                    isPreviewLoading ||
                    isGenerating ||
                    !!draft
                  }
                  className="inline-flex cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition hover:bg-slate-50 disabled:opacity-60">
                  {isPreviewLoading
                    ? "Завантаження перегляду…"
                    : "Переглянути текст з файлу"}
                </button>
              </div>
              {filePreview ? (
                <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Уривок тексту з файлу ({filePreview.excerptShownChars} з{" "}
                    {filePreview.totalChars.toLocaleString("uk-UA")} символів)
                  </p>
                  <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-white p-3 text-xs leading-relaxed text-slate-800 ring-1 ring-slate-200">
                    {filePreview.excerpt}
                  </pre>
                  {normalizedDocForRegen ? (
                    <p className="mt-2 text-xs text-emerald-700">
                      Повний нормалізований текст збережено для перегенерації
                      питань (до 8 тис. символів).
                    </p>
                  ) : (
                    <p className="mt-2 text-xs text-amber-700">
                      Документ довший за 8 тис. символів — у перегенерації
                      питань контекст файлу не передається (лише тема та поточні
                      питання).
                    </p>
                  )}
                </div>
              ) : null}
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">
                Складність
              </label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as Difficulty)}
                className="w-full cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-200">
                {DIFFICULTY_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">
                Кількість питань (1–50)
              </label>
              <input
                type="number"
                min={1}
                max={50}
                value={questionCount}
                onChange={(e) =>
                  setQuestionCount(
                    Math.min(50, Math.max(1, Number(e.target.value) || 1)),
                  )
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-200"
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-3 block text-sm font-medium text-slate-700">
                Типи питань (модель використає лише обрані)
              </label>
              <div className="flex flex-wrap gap-3">
                {QUESTION_TYPE_OPTIONS.map((option) => {
                  const isActive = questionTypes.includes(option.value);
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => toggleQuestionType(option.value)}
                      className={`cursor-pointer rounded-full px-4 py-2 text-sm font-medium transition ${
                        isActive
                          ? "bg-violet-700 text-white"
                          : "border border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50"
                      }`}>
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {error && !draft ? (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-700">
              {failedRun?.outcome && failedRun.outcome in OUTCOME_META ? (
                <p className="mb-1 font-semibold">
                  {
                    OUTCOME_META[failedRun.outcome as GenerationOutcome]
                      .label
                  }
                  :{" "}
                  {
                    OUTCOME_META[failedRun.outcome as GenerationOutcome]
                      .description
                  }
                </p>
              ) : null}
              <p className="break-words">{error}</p>
              {failedRun ? (
                <Link
                  href={`/generations/${failedRun.id}`}
                  className="mt-2 inline-flex font-semibold text-rose-800 underline-offset-2 hover:underline">
                  Переглянути відповідь моделі та аналіз якості →
                </Link>
              ) : null}
            </div>
          ) : null}

          {isGenerating ? (
            <p className="text-sm text-slate-500">
              Модель генерує тест. Для локальних моделей це може тривати
              кілька хвилин — сторінку не потрібно оновлювати.
            </p>
          ) : null}

          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={!canGenerate || isGenerating || !!draft}
              className="inline-flex cursor-pointer items-center justify-center rounded-2xl bg-violet-700 px-6 py-3 text-sm font-semibold text-white transition hover:bg-violet-800 disabled:opacity-60">
              {isGenerating ? "Генерація..." : "Згенерувати тест"}
            </button>
            {draft ? (
              <p className="self-center text-sm text-slate-500">
                Щоб згенерувати заново, спочатку відкинь чернетку.
              </p>
            ) : null}
          </div>
        </form>

        {draft ? (
          <div className="mt-8 space-y-8">
            {error ? (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-700">
                {error}
              </div>
            ) : null}

            <div className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm">
              <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
                    Редагування чернетки
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    Змінюй тексти, варіанти та правильні відповіді перед
                    збереженням.
                  </p>
                  {generationMeta ? (
                    <p className="mt-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
                      У промпт ШІ потрапило{" "}
                      <span className="font-semibold">
                        {generationMeta.documentPromptChars.toLocaleString(
                          "uk-UA",
                        )}
                      </span>{" "}
                      з{" "}
                      <span className="font-semibold">
                        {generationMeta.documentTotalChars.toLocaleString(
                          "uk-UA",
                        )}
                      </span>{" "}
                      символів тексту документа; опис викладача в промпті — до{" "}
                      <span className="font-semibold">
                        {generationMeta.descriptionPromptChars.toLocaleString(
                          "uk-UA",
                        )}
                      </span>{" "}
                      символів.
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={isSaving || !canSaveDraft}
                    className="inline-flex cursor-pointer items-center justify-center rounded-2xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60">
                    {isSaving ? "Збереження..." : "Зберегти в мої тести"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDraft(null);
                      setError("");
                      setGenerationMeta(null);
                      setGenerationRunId(null);
                      setNormalizedDocForRegen(null);
                    }}
                    className="inline-flex cursor-pointer items-center justify-center rounded-2xl border border-slate-300 bg-white px-5 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50">
                    Відкинути чернетку
                  </button>
                </div>
              </div>

              <div className="space-y-6 rounded-2xl border border-slate-200 bg-slate-50/50 p-6">
                <h2 className="text-lg font-semibold text-slate-900">
                  Основна інформація
                </h2>
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  <div className="md:col-span-2">
                    <label className="mb-2 block text-sm font-medium text-slate-700">
                      Тема
                    </label>
                    <input
                      type="text"
                      value={draft.topic || draft.title}
                      onChange={(e) => {
                        const v = e.target.value;
                        setDraft((d) =>
                          d ? { ...d, title: v, topic: v } : null,
                        );
                      }}
                      className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-200"
                    />
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">
                      Складність
                    </label>
                    <select
                      value={draft.difficulty}
                      onChange={(e) =>
                        setDraft((d) =>
                          d
                            ? {
                                ...d,
                                difficulty: e.target.value as Difficulty,
                              }
                            : null,
                        )
                      }
                      className="w-full cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-200">
                      {DIFFICULTY_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-2">
                    <label className="mb-2 block text-sm font-medium text-slate-700">
                      Опис тесту
                    </label>
                    <textarea
                      value={draft.description ?? ""}
                      onChange={(e) =>
                        setDraft((d) =>
                          d ? { ...d, description: e.target.value } : null,
                        )
                      }
                      rows={3}
                      className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-200"
                    />
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">
                      Кількість питань
                    </label>
                    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700">
                      {draft.questions.length}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="mb-3 block text-sm font-medium text-slate-700">
                    Типи питань у тесті
                  </label>
                  <div className="flex flex-wrap gap-3">
                    {QUESTION_TYPE_OPTIONS.map((option) => {
                      const isActive = draft.questionTypes.includes(
                        option.value,
                      );
                      return (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() => toggleDraftQuestionType(option.value)}
                          className={`cursor-pointer rounded-full px-4 py-2 text-sm font-medium transition ${
                            isActive
                              ? "bg-slate-900 text-white"
                              : "border border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50"
                          }`}>
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 className="text-xl font-semibold text-slate-900">
                    Питання
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Редагуй кожне питання або натисни «Перегенерувати» — ШІ
                    замінить лише це питання.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addDraftQuestion}
                  className="inline-flex cursor-pointer items-center justify-center rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800">
                  + Додати питання
                </button>
              </div>

              <div className="grid gap-6">
                {draft.questions.map((question, index) => (
                  <CreateQuestionFormCard
                    key={question.id}
                    question={question}
                    index={index}
                    onChange={(updatedQuestion) =>
                      updateDraftQuestion(index, updatedQuestion)
                    }
                    onRemove={() => removeDraftQuestion(index)}
                    onRegenerate={() => void handleRegenerateQuestion(index)}
                    regenerateLoading={
                      regeneratingQuestionIndex === index
                    }
                    regenerateDisabled={
                      isGenerating ||
                      (regeneratingQuestionIndex !== null &&
                        regeneratingQuestionIndex !== index)
                    }
                  />
                ))}
              </div>
            </div>

            {generationRunId ? (
              <QualityAnalysisSection runId={generationRunId} autoAnalyze />
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
