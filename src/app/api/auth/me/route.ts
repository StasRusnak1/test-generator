import { getCurrentUser } from "@/lib/auth/get-user-from-request";
import { errorResponse, successResponse } from "@/lib/utils/api-response";

export async function GET() {
  try {
    const user = await getCurrentUser();

    if (!user) {
      return errorResponse("Неавторизовано", 401);
    }

    return successResponse(user);
  } catch (error) {
    console.error("GET /api/auth/me error:", error);
    return errorResponse("Не вдалося отримати дані користувача");
  }
}
