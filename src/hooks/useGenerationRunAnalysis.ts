"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { analyzeGenerationRun, getGenerationRun } from "@/services/quality.service";
import {
  ANALYSIS_BACKEND_IDS,
  type AnalysisBackendId,
  type GenerationRunDetail,
} from "@/types/quality";

/**
 * Завантажує запуск генерації та (опційно) виконує відсутні аналізи якості.
 * Бекенди аналізуються послідовно (спершу ембединги): докази судді S_distractors
 * зберігаються першим аналізом і повторно використовуються другим (§6.4.6).
 */
export function useGenerationRunAnalysis(
  runId: string | null | undefined,
  options: { autoAnalyze?: boolean } = {},
) {
  const { autoAnalyze = false } = options;
  const [run, setRun] = useState<GenerationRunDetail | null>(null);
  const [isLoading, setIsLoading] = useState(Boolean(runId));
  const [error, setError] = useState("");
  const [pending, setPending] = useState<AnalysisBackendId[]>([]);
  const [analysisError, setAnalysisError] = useState("");
  const autoStartedFor = useRef<string | null>(null);

  const analyzeMissing = useCallback(
    async (target: GenerationRunDetail, backends: readonly AnalysisBackendId[]) => {
      const missing = backends.filter((b) => !target.analyses.some((a) => a.backend === b));
      if (missing.length === 0 || target.outcome === "infrastructure_failed") {
        return;
      }
      setAnalysisError("");
      setPending(missing);
      try {
        for (const backend of missing) {
          const analysis = await analyzeGenerationRun(target._id, backend);
          setRun((prev) =>
            prev && prev._id === target._id
              ? { ...prev, analyses: [...prev.analyses.filter((a) => a.backend !== backend), analysis] }
              : prev,
          );
          setPending((prev) => prev.filter((b) => b !== backend));
        }
      } catch (err) {
        setAnalysisError(err instanceof Error ? err.message : "Не вдалося виконати аналіз якості");
      } finally {
        setPending([]);
      }
    },
    [],
  );

  useEffect(() => {
    if (!runId) {
      setRun(null);
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    async function load(id: string) {
      try {
        setIsLoading(true);
        setError("");
        const data = await getGenerationRun(id);
        if (cancelled) {
          return;
        }
        setRun(data);
        if (autoAnalyze && autoStartedFor.current !== id) {
          autoStartedFor.current = id;
          void analyzeMissing(data, ANALYSIS_BACKEND_IDS);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Не вдалося завантажити запуск генерації");
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }
    void load(runId);
    return () => {
      cancelled = true;
    };
  }, [runId, autoAnalyze, analyzeMissing]);

  const analyzeAll = useCallback(() => {
    if (run) {
      void analyzeMissing(run, ANALYSIS_BACKEND_IDS);
    }
  }, [run, analyzeMissing]);

  return { run, isLoading, error, pending, analysisError, analyzeAll };
}
