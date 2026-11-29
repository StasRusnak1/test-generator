"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { logoutUser } from "@/services/auth.service";

type HeaderAuthActionsProps = {
  user: {
    _id: string;
    name: string;
    email: string;
  } | null;
};

export function HeaderAuthActions({ user }: HeaderAuthActionsProps) {
  const router = useRouter();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogout = async () => {
    try {
      setIsLoggingOut(true);
      await logoutUser();
      router.push("/auth/login");
      router.refresh();
    } catch (error) {
      console.error("Logout error:", error);
      setIsLoggingOut(false);
    }
  };

  if (!user) {
    return (
      <div className="flex items-center gap-3">
        <Link
          href="/auth/login"
          className="inline-flex cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-50">
          Увійти
        </Link>

        <Link
          href="/auth/register"
          className="inline-flex cursor-pointer items-center justify-center rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800">
          Реєстрація
        </Link>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3">
      <div className="hidden max-w-[14rem] rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2 md:block">
        <p className="truncate text-sm font-semibold text-slate-900" title={user.name}>
          {user.name}
        </p>
        <p
          className="truncate text-xs text-slate-500"
          title={user.email}>
          {user.email}
        </p>
      </div>

      <button
        type="button"
        onClick={handleLogout}
        disabled={isLoggingOut}
        className="inline-flex items-center justify-center rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60">
        {isLoggingOut ? "Вихід..." : "Вийти"}
      </button>
    </div>
  );
}
