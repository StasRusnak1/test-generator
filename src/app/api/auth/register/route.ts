import bcrypt from "bcryptjs";
import { registerSchema } from "@/lib/validations/auth";
import { connectToDatabase } from "@/lib/db/mongodb";
import { User } from "@/models/User";
import { errorResponse, successResponse } from "@/lib/utils/api-response";
import { ZodError } from "zod";

export async function POST(request: Request) {
  try {
    await connectToDatabase();

    const body = await request.json();
    const validatedData = registerSchema.parse(body);

    const existingUser = await User.findOne({
      email: validatedData.email.toLowerCase(),
    });

    if (existingUser) {
      return errorResponse("Користувач із таким email уже існує", 409);
    }

    const passwordHash = await bcrypt.hash(validatedData.password, 10);

    const newUser = await User.create({
      name: validatedData.name,
      email: validatedData.email.toLowerCase(),
      passwordHash,
    });

    return successResponse(
      {
        _id: newUser._id,
        name: newUser.name,
        email: newUser.email,
      },
      201,
    );
  } catch (error: unknown) {
    console.error("POST /api/auth/register error:", error);

    if (error instanceof ZodError) {
      return errorResponse("Validation failed", 400, error.issues);
    }

    return errorResponse("Не вдалося зареєструвати користувача");
  }
}
