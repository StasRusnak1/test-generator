"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  displaySectionLabel,
  normalizeSectionStorageKey,
  SECTION_NONE_KEY,
} from "@/lib/tests/test-section";
import { getTests } from "@/services/tests.service";
import { Test } from "@/types/test";
import { TestCard } from "./TestCard";

type SectionGroup = {
  key: string;
  label: string;
  tests: Test[];
};

function testsCountLabel(n: number): string {
  if (n === 1) {
    return "1 тест";
  }
  if (n >= 2 && n <= 4) {
    return `${n} тести`;
  }
  return `${n} тестів`;
}

export function TestsPageContent() {
  const [tests, setTests] = useState<Test[]>([]);
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadTests() {
      try {
        setIsLoading(true);
        setError("");

        const data = await getTests();
        setTests(data);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Не вдалося завантажити тести";
        setError(message);
      } finally {
        setIsLoading(false);
      }
    }

    loadTests();
  }, []);

  const filteredTests = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    if (!normalizedSearch) {
      return tests;
    }

    return tests.filter((test) => {
      const sectionLabel = displaySectionLabel(test.section).toLowerCase();
      return (
        test.title.toLowerCase().includes(normalizedSearch) ||
        test.topic.toLowerCase().includes(normalizedSearch) ||
        (test.description || "").toLowerCase().includes(normalizedSearch) ||
        sectionLabel.includes(normalizedSearch)
      );
    });
  }, [tests, search]);

  const groupedBySection = useMemo((): SectionGroup[] => {
    const map = new Map<string, { tests: Test[]; label: string }>();

    for (const t of filteredTests) {
      const key = normalizeSectionStorageKey(t.section);
      if (!map.has(key)) {
        map.set(key, {
          tests: [],
          label:
            key === SECTION_NONE_KEY
              ? "Без розділу"
              : displaySectionLabel(t.section),
        });
      }
      map.get(key)!.tests.push(t);
    }

    const entries: SectionGroup[] = [...map.entries()].map(([key, data]) => {
      const sorted = [...data.tests].sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
      return {
        key,
        label: data.label,
        tests: sorted,
      };
    });

    entries.sort((a, b) => {
      if (a.key === SECTION_NONE_KEY) {
        return 1;
      }
      if (b.key === SECTION_NONE_KEY) {
        return -1;
      }
      return a.label.localeCompare(b.label, "uk");
    });
    return entries;
  }, [filteredTests]);

  const showNoTestsAtAll = !isLoading && !error && tests.length === 0;

  const showSearchNoResults =
    !isLoading &&
    !error &&
    tests.length > 0 &&
    filteredTests.length === 0 &&
    groupedBySection.length === 0;

  const showMainList =
    !isLoading && !error && groupedBySection.length > 0;

  return (
    <section className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 rounded-3xl bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 p-8 text-white shadow-xl">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <p className="mb-3 inline-flex rounded-full bg-white/10 px-3 py-1 text-xs font-medium tracking-wide text-slate-200">
                Керування тестами
              </p>

              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
                Мої тести
              </h1>

              <p className="mt-3 text-sm leading-6 text-slate-300 sm:text-base">
                Тут зберігаються всі створені тести. Ти можеш переглядати їх,
                шукати потрібні, переходити до проходження та надалі редагувати.
              </p>
            </div>

            <div className="flex flex-shrink-0 flex-wrap gap-3">
              <Link
                href="/tests/create/ai"
                className="inline-flex cursor-pointer items-center justify-center rounded-2xl border border-white/30 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/20">
                Створити з ШІ
              </Link>
              <Link
                href="/tests/create"
                className="inline-flex cursor-pointer items-center justify-center rounded-2xl border border-white/25 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/20">
                Створити вручну
              </Link>
            </div>
          </div>
        </div>

        <div className="mb-8 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Пошук тестів
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Знайди тест за назвою, розділом або описом
              </p>
            </div>

            <div className="w-full lg:max-w-md">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Назва, розділ, опис…"
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-slate-900 focus:ring-4 focus:ring-slate-200"
              />
            </div>
          </div>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <div
                key={index}
                className="animate-pulse rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="mb-4 h-6 w-2/3 rounded bg-slate-200"></div>
                <div className="mb-2 h-4 w-1/3 rounded bg-slate-200"></div>
                <div className="mb-5 h-4 w-full rounded bg-slate-200"></div>
                <div className="mb-5 h-4 w-5/6 rounded bg-slate-200"></div>
                <div className="mb-5 grid grid-cols-3 gap-3">
                  <div className="h-16 rounded-xl bg-slate-100"></div>
                  <div className="h-16 rounded-xl bg-slate-100"></div>
                  <div className="h-16 rounded-xl bg-slate-100"></div>
                </div>
                <div className="flex gap-3">
                  <div className="h-10 w-28 rounded-xl bg-slate-200"></div>
                  <div className="h-10 w-28 rounded-xl bg-slate-200"></div>
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-700 shadow-sm">
            <h3 className="text-lg font-semibold">
              Не вдалося завантажити тести
            </h3>
            <p className="mt-2 text-sm">{error}</p>
          </div>
        ) : showNoTestsAtAll ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-12 text-center shadow-sm">
            <div className="mx-auto max-w-md">
              <h3 className="text-2xl font-semibold text-slate-900">
                Тести ще відсутні
              </h3>
              <p className="mt-3 text-sm leading-6 text-slate-500">
                У тебе поки немає створених тестів. Створи перший тест — за
                потреби одразу вкажи для нього розділ.
              </p>

              <Link
                href="/tests/create"
                className="mt-6 inline-flex cursor-pointer items-center justify-center rounded-2xl bg-slate-900 px-5 py-3 text-sm font-medium text-white transition hover:bg-slate-800">
                Створити перший тест
              </Link>
            </div>
          </div>
        ) : showSearchNoResults ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-12 text-center shadow-sm">
            <h3 className="text-xl font-semibold text-slate-900">
              Нічого не знайдено
            </h3>
            <p className="mt-2 text-sm text-slate-500">
              Спробуй змінити запит пошуку.
            </p>
          </div>
        ) : showMainList ? (
          <>
            <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
              <p className="text-sm text-slate-500">
                Знайдено тестів:{" "}
                <span className="font-semibold text-slate-900">
                  {filteredTests.length}
                </span>
              </p>
            </div>

            <div className="space-y-12">
              {groupedBySection.map((group) => (
                <section key={group.key}>
                  <h2 className="mb-4 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-lg font-semibold text-slate-900">
                    <span>{group.label}</span>
                    <span className="text-sm font-normal text-slate-500">
                      ({testsCountLabel(group.tests.length)})
                    </span>
                  </h2>
                  <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
                    {group.tests.map((test) => (
                      <TestCard key={test._id} test={test} />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
