import Link from "next/link";

function HeroIllustration() {
  return (
    <div className="relative overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 shadow-xl">
      <div className="absolute inset-0 bg-gradient-to-br from-sky-50 via-white to-violet-50" />

      <div className="relative grid gap-4">
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="h-4 w-28 rounded bg-slate-200" />
            <div className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700">
              Тест
            </div>
          </div>

          <div className="space-y-2">
            <div className="h-3 w-full rounded bg-slate-200" />
            <div className="h-3 w-4/5 rounded bg-slate-200" />
            <div className="h-3 w-3/5 rounded bg-slate-200" />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 h-4 w-24 rounded bg-slate-200" />
            <div className="space-y-2">
              <div className="h-3 w-full rounded bg-sky-100" />
              <div className="h-3 w-4/5 rounded bg-sky-100" />
              <div className="h-3 w-2/3 rounded bg-sky-100" />
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 h-4 w-20 rounded bg-slate-200" />
            <div className="flex h-[72px] items-end gap-2">
              <div
                className="w-1/4 rounded-t bg-violet-200"
                style={{ height: "35%" }}
              />
              <div
                className="w-1/4 rounded-t bg-violet-300"
                style={{ height: "55%" }}
              />
              <div
                className="w-1/4 rounded-t bg-violet-400"
                style={{ height: "75%" }}
              />
              <div
                className="w-1/4 rounded-t bg-violet-500"
                style={{ height: "90%" }}
              />
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-900 p-5 text-white shadow-sm">
          <div className="mb-2 text-sm text-slate-300">
            Результат проходження
          </div>
          <div className="text-3xl font-bold">86%</div>
          <div className="mt-2 h-2 w-full rounded-full bg-white/10">
            <div className="h-2 w-[86%] rounded-full bg-white" />
          </div>
        </div>
      </div>
    </div>
  );
}

function FeatureCard({
  title,
  text,
  icon,
}: {
  title: string;
  text: string;
  icon: string;
}) {
  return (
    <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-xl text-white">
        {icon}
      </div>
      <h3 className="text-xl font-semibold text-slate-900">{title}</h3>
      <p className="mt-3 text-sm leading-6 text-slate-600">{text}</p>
    </article>
  );
}

function StepCard({
  number,
  title,
  text,
}: {
  number: string;
  title: string;
  text: string;
}) {
  return (
    <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-lg font-bold text-slate-900">
        {number}
      </div>
      <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
      <p className="mt-3 text-sm leading-6 text-slate-600">{text}</p>
    </article>
  );
}

export default function HomePage() {
  return (
    <section className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid items-center gap-10 lg:grid-cols-2">
          <div className="max-w-2xl">
            <div className="mb-4 inline-flex rounded-full bg-slate-900 px-4 py-1.5 text-xs font-semibold tracking-wide text-white">
              Платформа для роботи з тестовими завданнями
            </div>

            <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl lg:text-6xl">
              Створюй, проходь і аналізуй тести в одному середовищі
            </h1>

            <p className="mt-6 text-base leading-8 text-slate-600 sm:text-lg">
              Застосунок дозволяє швидко формувати тестові завдання, працювати з
              питаннями різних типів, проходити тести та отримувати зручний
              результат перевірки знань. Система створена як основа для
              подальшого розширення інтелектуальними можливостями генерації.
            </p>

            <div className="mt-8 flex flex-wrap gap-4">
              <Link
                href="/tests"
                className="inline-flex items-center justify-center rounded-2xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white transition hover:bg-slate-800">
                Почати роботу
              </Link>{" "}
            </div>
          </div>

          <HeroIllustration />
        </div>

        <div className="mt-20">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-400">
              Основні можливості
            </p>
            <h2 className="mt-3 text-3xl font-bold text-slate-900 sm:text-4xl">
              Усе необхідне для організації тестування
            </h2>
            <p className="mt-4 text-base leading-7 text-slate-600">
              Система орієнтована на зручну роботу з тестами та комфортну
              взаємодію користувача з навчальним матеріалом.
            </p>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-2 xl:grid-cols-4">
            <FeatureCard
              icon="✍️"
              title="Створення тестів"
              text="Формуй тестові завдання вручну, додавай питання, варіанти відповідей та пояснення у зручному інтерфейсі."
            />
            <FeatureCard
              icon="📚"
              title="Різні типи питань"
              text="Підтримуються питання з одиночним вибором, множинним вибором, правда/неправда та короткою відповіддю."
            />
            <FeatureCard
              icon="✅"
              title="Проходження тестів"
              text="Користувач може безпосередньо проходити створені тести та отримувати підсумковий результат перевірки."
            />
            <FeatureCard
              icon="📈"
              title="Результати й аналіз"
              text="Система дає змогу переглядати підсумки проходження тестів та оцінювати рівень засвоєння матеріалу."
            />
          </div>
        </div>

        <div className="mt-20">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-400">
              Як працює система
            </p>
            <h2 className="mt-3 text-3xl font-bold text-slate-900 sm:text-4xl">
              Простий сценарій взаємодії
            </h2>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            <StepCard
              number="1"
              title="Створи тест"
              text="Користувач задає назву, тему, опис і додає питання з потрібними варіантами відповідей."
            />
            <StepCard
              number="2"
              title="Пройди перевірку"
              text="Тест відкривається у вебінтерфейсі, де можна вибрати відповіді та завершити проходження."
            />
            <StepCard
              number="3"
              title="Отримай результат"
              text="Після завершення система формує підсумок і показує, наскільки успішно виконано тест."
            />
          </div>
        </div>

        <div className="mt-20 rounded-[2rem] bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 px-8 py-10 text-white shadow-xl">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-bold tracking-tight">
                Готовий перейти до роботи з тестами?
              </h2>
              <p className="mt-3 text-sm leading-7 text-slate-300 sm:text-base">
                Відкрий список тестів, створи власний набір запитань або
                розпочни роботу з платформою вже зараз.
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <Link
                href="/tests"
                className="inline-flex items-center justify-center rounded-2xl bg-white px-5 py-3 text-sm font-semibold text-slate-900 transition hover:bg-slate-100">
                Розпочати
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
