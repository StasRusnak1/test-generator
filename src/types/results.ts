import type { Test } from "@/types/test";

export interface SubmittedAnswer {
  questionId: string;
  selectedAnswers: string[];
  isCorrect: boolean;
}

export interface Result {
  _id: string;
  userId: string;
  testId: string;
  answers: SubmittedAnswer[];
  score: number;
  totalQuestions: number;
  percentage: number;
  timeSpent: number;
  createdAt: string;
  updatedAt: string;
}

export interface ResultWithTest extends Result {
  test: Test;
}

export interface ResultListItem {
  _id: string;
  testId: string;
  test: {
    _id: string;
    title: string;
    topic: string;
    section?: string;
  } | null;
  score: number;
  totalQuestions: number;
  percentage: number;
  timeSpent: number;
  createdAt: string;
}

export interface SubmitTestPayload {
  answers: {
    questionId: string;
    selectedAnswers: string[];
  }[];
  timeSpent?: number;
}

export interface SubmitTestResponse {
  resultId: string;
  score: number;
  totalQuestions: number;
  percentage: number;
}
