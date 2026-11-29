import { ApiErrorResponse, ApiSuccessResponse } from "@/types/test";
import { AuthUser, LoginPayload, RegisterPayload } from "@/types/auth";

export async function registerUser(
  payload: RegisterPayload,
): Promise<AuthUser> {
  const response = await fetch("/api/auth/register", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const data: ApiSuccessResponse<AuthUser> | ApiErrorResponse =
    await response.json();

  if (!response.ok || !data.success) {
    throw new Error(
      "message" in data ? data.message : "Не вдалося зареєструватися",
    );
  }

  return data.data;
}

export async function loginUser(payload: LoginPayload): Promise<AuthUser> {
  const response = await fetch("/api/auth/login", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const data: ApiSuccessResponse<AuthUser> | ApiErrorResponse =
    await response.json();

  if (!response.ok || !data.success) {
    throw new Error(
      "message" in data ? data.message : "Не вдалося виконати вхід",
    );
  }

  return data.data;
}

export async function logoutUser(): Promise<void> {
  const response = await fetch("/api/auth/logout", {
    method: "POST",
  });

  const data: ApiSuccessResponse<{ message: string }> | ApiErrorResponse =
    await response.json();

  if (!response.ok || !data.success) {
    throw new Error(
      "message" in data ? data.message : "Не вдалося виконати вихід",
    );
  }
}

export async function getMe(): Promise<AuthUser> {
  const response = await fetch("/api/auth/me", {
    method: "GET",
    cache: "no-store",
  });

  const data: ApiSuccessResponse<AuthUser> | ApiErrorResponse =
    await response.json();

  if (!response.ok || !data.success) {
    throw new Error(
      "message" in data ? data.message : "Не вдалося отримати користувача",
    );
  }

  return data.data;
}
