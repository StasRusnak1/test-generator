import { connectToDatabase } from "@/lib/db/mongodb";
import { getCurrentUser } from "@/lib/auth/get-user-from-request";
import { errorResponse, successResponse } from "@/lib/utils/api-response";
import { Result } from "@/models/Result";
import mongoose from "mongoose";
import type { ResultWithTest } from "@/types/results";
import type { Test } from "@/types/test";

type RouteContext = {
  params: Promise<{
    resultId: string;
  }>;
};

function isValidObjectId(id: string) {
  return mongoose.Types.ObjectId.isValid(id);
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    await connectToDatabase();

    const currentUser = await getCurrentUser();

    if (!currentUser) {
      return errorResponse("Неавторизовано", 401);
    }

    const { resultId } = await context.params;

    if (!isValidObjectId(resultId)) {
      return errorResponse("Invalid result id", 400);
    }

    const doc = await Result.findOne({
      _id: resultId,
      userId: currentUser._id,
    })
      .populate("testId")
      .lean();

    if (!doc) {
      return errorResponse("Result not found", 404);
    }

    const plain = JSON.parse(JSON.stringify(doc)) as {
      _id: string;
      userId: string;
      answers: ResultWithTest["answers"];
      score: number;
      totalQuestions: number;
      percentage: number;
      timeSpent?: number;
      createdAt: string;
      updatedAt: string;
      testId: Test & { _id: string };
    };

    const testPopulated = plain.testId;

    if (!testPopulated || typeof testPopulated !== "object") {
      return errorResponse("Test data unavailable", 404);
    }

    const payload: ResultWithTest = {
      _id: plain._id,
      userId: plain.userId,
      testId: testPopulated._id,
      answers: plain.answers,
      score: plain.score,
      totalQuestions: plain.totalQuestions,
      percentage: plain.percentage,
      timeSpent: plain.timeSpent ?? 0,
      createdAt: plain.createdAt,
      updatedAt: plain.updatedAt,
      test: testPopulated as Test,
    };

    return successResponse(payload);
  } catch (error) {
    console.error("GET /api/results/[resultId] error:", error);
    return errorResponse("Failed to fetch result");
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    await connectToDatabase();

    const currentUser = await getCurrentUser();

    if (!currentUser) {
      return errorResponse("Неавторизовано", 401);
    }

    const { resultId } = await context.params;

    if (!isValidObjectId(resultId)) {
      return errorResponse("Invalid result id", 400);
    }

    const deleted = await Result.findOneAndDelete({
      _id: resultId,
      userId: currentUser._id,
    });

    if (!deleted) {
      return errorResponse("Result not found", 404);
    }

    return successResponse({ message: "Result deleted successfully" });
  } catch (error) {
    console.error("DELETE /api/results/[resultId] error:", error);
    return errorResponse("Failed to delete result");
  }
}
