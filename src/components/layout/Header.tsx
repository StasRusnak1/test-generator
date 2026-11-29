import Image from "next/image";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/get-user-from-request";
import { HeaderAuthActions } from "./HeaderAuthActions";

export async function Header() {
  const user = await getCurrentUser();

  return (
    <header className="sticky top-0 z-50 border-b print:hidden border-slate-200 bg-white/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex cursor-pointer items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-slate-900 shadow-sm ring-1 ring-slate-900/10">
              <Image
                src="/logo.png"
                alt="LearnTrack"
                width={40}
                height={40}
                className="h-full w-full object-contain p-1.5"
                priority
              />
            </div>

            <div>
              <p className="text-sm font-semibold tracking-tight text-slate-900">
                LearnTrack
              </p>
              <p className="text-xs text-slate-500">
                Генерація та проходження тестів
              </p>
            </div>
          </Link>

          {user ? (
            <nav className="hidden items-center gap-6 md:flex">
              <Link
                href="/tests"
                className="cursor-pointer text-sm font-medium text-slate-600 transition hover:text-slate-900">
                Мої тести
              </Link>
              <Link
                href="/results"
                className="cursor-pointer text-sm font-medium text-slate-600 transition hover:text-slate-900">
                Мої результати
              </Link>
              <Link
                href="/generations"
                className="cursor-pointer text-sm font-medium text-slate-600 transition hover:text-slate-900">
                Генерації
              </Link>
              <Link
                href="/experiments"
                className="cursor-pointer text-sm font-medium text-slate-600 transition hover:text-slate-900">
                Експерименти
              </Link>
            </nav>
          ) : null}
        </div>

        <HeaderAuthActions
          user={
            user
              ? {
                  _id: user._id.toString(),
                  name: user.name,
                  email: user.email,
                }
              : null
          }
        />
      </div>
    </header>
  );
}
