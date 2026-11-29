import Link from "next/link";

export default function UnauthorizedPage() {
  return (
    <section className="min-h-screen bg-slate-50">
      <div className="mx-auto flex min-h-[80vh] max-w-3xl items-center justify-center px-4 py-16 sm:px-6 lg:px-8">
        <div className="w-full rounded-[2rem] border border-amber-200 bg-white p-10 text-center shadow-lg">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-100 text-2xl">
            🔒
          </div>

          <h1 className="mt-6 text-3xl font-bold text-slate-900">
            Потрібна авторизація
          </h1>

          <p className="mt-4 text-sm leading-7 text-slate-600 sm:text-base">
            Щоб отримати доступ до цієї сторінки, спочатку потрібно увійти в
            систему або створити обліковий запис.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/auth/login"
              className="inline-flex items-center justify-center rounded-2xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800">
              Увійти
            </Link>

            <Link
              href="/auth/register"
              className="inline-flex items-center justify-center rounded-2xl border border-slate-300 bg-white px-5 py-3 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-50">
              Зареєструватися
            </Link>

            <Link
              href="/"
              className="inline-flex items-center justify-center rounded-2xl border border-slate-300 bg-white px-5 py-3 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-50">
              На головну
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
