import Link from "next/link";

export default function NotFound() {
  return (
    <section className="min-h-screen bg-slate-50">
      <div className="mx-auto flex min-h-[80vh] max-w-3xl items-center justify-center px-4 py-16 sm:px-6 lg:px-8">
        <div className="w-full rounded-[2rem] border border-slate-200 bg-white p-10 text-center shadow-lg">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 text-2xl">
            404
          </div>

          <h1 className="mt-6 text-3xl font-bold text-slate-900">
            Такої сторінки не існує
          </h1>

          <p className="mt-4 text-sm leading-7 text-slate-600 sm:text-base">
            Можливо, адреса була введена неправильно або сторінку було
            переміщено чи видалено.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center justify-center rounded-2xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800">
              На головну
            </Link>

            <Link
              href="/tests"
              className="inline-flex items-center justify-center rounded-2xl border border-slate-300 bg-white px-5 py-3 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-50">
              До тестів
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
