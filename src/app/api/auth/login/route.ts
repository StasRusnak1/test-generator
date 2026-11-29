import bcrypt from "bcryptjs";
import { loginSchema } from "@/lib/validations/auth";
import { connectToDatabase } from "@/lib/db/mongodb";
import { User } from "@/models/User";
import { errorResponse, successResponse } from "@/lib/utils/api-response";
import { signToken } from "@/lib/auth/jwt";
import { cookies } from "next/headers";
import { ZodError } from "zod";

export async function POST(request: Request) {
  try {
    await connectToDatabase();

    const body = await request.json();
    const validatedData = loginSchema.parse(body);

    const user = await User.findOne({
      email: validatedData.email.toLowerCase(),
    });

    if (!user) {
      return errorResponse("Неправильний email або пароль", 401);
    }

    const isPasswordValid = await bcrypt.compare(
      validatedData.password,
      user.passwordHash,
    );

    if (!isPasswordValid) {
      return errorResponse("Неправильний email або пароль", 401);
    }

    const token = signToken({
      userId: user._id.toString(),
      email: user.email,
    });

    const cookieStore = await cookies();

    cookieStore.set("token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return successResponse({
      _id: user._id,
      name: user.name,
      email: user.email,
    });
  } catch (error: unknown) {
    console.error("POST /api/auth/login error:", error);

    if (error instanceof ZodError) {
      return errorResponse("Validation failed", 400, error.issues);
    }

    return errorResponse("Не вдалося виконати вхід");
  }
}
