import { connectToDatabase } from "@/lib/db/mongodb";
import { updateTestSchema } from "@/lib/validations/test";
import { errorResponse, successResponse } from "@/lib/utils/api-response";
import { Test } from "@/models/Test";
import mongoose from "mongoose";
import { getCurrentUser } from "@/lib/auth/get-user-from-request";
import { ZodError } from "zod";

type RouteContext = {
  params: Promise<{
    id: string;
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

    const { id } = await context.params;

    if (!isValidObjectId(id)) {
      return errorResponse("Invalid test id", 400);
    }

    const test = await Test.findOne({
      _id: id,
      createdBy: currentUser._id,
    });

    if (!test) {
      return errorResponse("Test not found", 404);
    }

    return successResponse(test);
  } catch (error) {
    console.error("GET /api/tests/[id] error:", error);
    return errorResponse("Failed to fetch test");
  }
}

export async function PUT(request: Request, context: RouteContext) {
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

    const body = await request.json();
    const validatedData = updateTestSchema.parse(body);

    const updatedTest = await Test.findOneAndUpdate(
      {
        _id: id,
        createdBy: currentUser._id,
      },
      validatedData,
      {
        new: true,
        runValidators: true,
      },
    );

    if (!updatedTest) {
      return errorResponse("Test not found", 404);
    }

    return successResponse(updatedTest);
  } catch (error: unknown) {
    console.error("PUT /api/tests/[id] error:", error);

    if (error instanceof ZodError) {
      return errorResponse("Validation failed", 400, error.issues);
    }

    return errorResponse("Failed to update test");
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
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

    const deletedTest = await Test.findOneAndDelete({
      _id: id,
      createdBy: currentUser._id,
    });

    if (!deletedTest) {
      return errorResponse("Test not found", 404);
    }

    return successResponse({ message: "Test deleted successfully" });
  } catch (error) {
    console.error("DELETE /api/tests/[id] error:", error);
    return errorResponse("Failed to delete test");
  }
}
