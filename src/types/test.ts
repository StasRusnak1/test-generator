import type { AiDocumentPromptMeta } from "@/lib/ai/test-generation-messages";

export type { AiDocumentPromptMeta };

export type QuestionType =
  | "single_choice"
  | "multiple_choice"
  | "true_false"
  | "short_answer";

export type Difficulty = "easy" | "medium" | "hard";

export type SourceType = "ai" | "manual";

export interface Question {
  id: string;
  type: QuestionType;
  text: string;
  options: string[];
  correctAnswers: string[];
  explanation?: string;
}

export interface Test {
  _id: string;
  title: string;
  topic: string;
  /** Розділ для групування на «Мої тести» / динаміка на «Мої результати» */
  section?: string;
  description?: string;
  difficulty: Difficulty;
  questionTypes: string[];
  questionCount: number;
  questions: Question[];
  sourceType: SourceType;
  generationRunId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTestPayload {
  title: string;
  topic: string;
  section?: string;
  description?: string;
  difficulty: Difficulty;
  questionTypes: string[];
  questionCount: number;
  questions: Question[];
  sourceType: SourceType;
  /** Лише при збереженні AI-чернетки (POST /api/tests) */
  generationRunId?: string;
}

export type AiGeneratedTestBundle = {
  test: CreateTestPayload;
  meta?: AiDocumentPromptMeta;
  /** Відсутній, якщо запис GenerationRun не вдалося зберегти */
  generationRunId?: string;
};

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

export interface ApiErrorResponse {
  success: false;
  message: string;
  details?: unknown;
}
