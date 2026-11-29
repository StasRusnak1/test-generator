import { connectToDatabase } from "@/lib/db/mongodb";
import { createTestRequestSchema } from "@/lib/validations/test";
import {
  findOwnedGenerationRunId,
  linkSavedTest,
} from "@/lib/generation-runs/record-generation-run";
import { errorResponse, successResponse } from "@/lib/utils/api-response";
import { Test } from "@/models/Test";
import { getCurrentUser } from "@/lib/auth/get-user-from-request";
import { ZodError } from "zod";

export async function GET() {
  try {
    await connectToDatabase();

    const currentUser = await getCurrentUser();

    if (!currentUser) {
      return errorResponse("Неавторизовано", 401);
    }

    const tests = await Test.find({
      createdBy: currentUser._id,
    }).sort({ createdAt: -1 });

    return successResponse(tests);
  } catch (error) {
    console.error("GET /api/tests error:", error);
    return errorResponse("Failed to fetch tests");
  }
}

export async function POST(request: Request) {
  try {
    await connectToDatabase();

    const currentUser = await getCurrentUser();

    if (!currentUser) {
      return errorResponse("Неавторизовано", 401);
    }

    const body = await request.json();
    const validatedData = createTestRequestSchema.parse(body);

    // Невалідний або чужий id ігнорується — збереження тесту працює як раніше
    const generationRunId = await findOwnedGenerationRunId(
      validatedData.generationRunId,
      currentUser._id,
      "full",
    );

    const newTest = await Test.create({
      title: validatedData.title,
      topic: validatedData.topic,
      section: validatedData.section ?? "",
      description: validatedData.description,
      difficulty: validatedData.difficulty,
      questionTypes: validatedData.questionTypes,
      questionCount: validatedData.questionCount,
      questions: validatedData.questions,
      sourceType: validatedData.sourceType,
      createdBy: currentUser._id,
      ...(generationRunId ? { generationRunId } : {}),
    });

    if (generationRunId) {
      await linkSavedTest(generationRunId, newTest._id);
    }

    return successResponse(newTest, 201);
  } catch (error: unknown) {
    console.error("POST /api/tests error:", error);

    if (error instanceof ZodError) {
      return errorResponse("Validation failed", 400, error.issues);
    }

    return errorResponse("Failed to create test");
  }
}
