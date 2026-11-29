import { connectToDatabase } from "@/lib/db/mongodb";
import { getCurrentUser } from "@/lib/auth/get-user-from-request";
import { gradeQuestion } from "@/lib/results/grade-question";
import { submitTestAnswersSchema } from "@/lib/validations/result";
import { errorResponse, successResponse } from "@/lib/utils/api-response";
import { Result } from "@/models/Result";
import { Test } from "@/models/Test";
import mongoose from "mongoose";
import { ZodError } from "zod";
import type { Question } from "@/types/test";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

function isValidObjectId(id: string) {
  return mongoose.Types.ObjectId.isValid(id);
}

export async function POST(request: Request, context: RouteContext) {
  try {
    await connectToDatabase();

    const currentUser = await getCurrentUser();

    if (!currentUser) {
      return errorResponse("Неавторизовано", 401);
    }

    const { id } = await context.params;

    if (!isValidObjectId(id)) {
      return errorResponse("Invalid test id", 400);
    }

    const testDoc = await Test.findOne({
      _id: id,
      createdBy: currentUser._id,
    }).lean();

    if (!testDoc) {
      return errorResponse("Test not found", 404);
    }

    const body = await request.json();
    const validated = submitTestAnswersSchema.parse(body);

    const questions = testDoc.questions as Question[];
    const byQuestionId = new Map(
      validated.answers.map((a) => [a.questionId, a.selectedAnswers]),
    );

    const gradedAnswers = questions.map((q) => {
      const selected = byQuestionId.get(q.id) ?? [];
      const isCorrect = gradeQuestion(q, selected);
      return {
        questionId: q.id,
        selectedAnswers: selected,
        isCorrect,
      };
    });

    const score = gradedAnswers.filter((a) => a.isCorrect).length;
    const totalQuestions = questions.length;
    const percentage =
      totalQuestions > 0
        ? Math.round((score / totalQuestions) * 100)
        : 0;

    const resultDoc = await Result.create({
      userId: currentUser._id,
      testId: testDoc._id,
      answers: gradedAnswers,
      score,
      totalQuestions,
      percentage,
      timeSpent: validated.timeSpent ?? 0,
    });

    return successResponse(
      {
        resultId: String(resultDoc._id),
        score,
        totalQuestions,
        percentage,
      },
      201,
    );
  } catch (error: unknown) {
    console.error("POST /api/tests/[id]/submit error:", error);

    if (error instanceof ZodError) {
      return errorResponse("Validation failed", 400, error.issues);
    }

    return errorResponse("Failed to submit test");
  }
}
