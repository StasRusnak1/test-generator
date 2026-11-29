import { z } from "zod";
import { ANALYSIS_BACKENDS } from "@/lib/experiments/experiment-config";

export const analyzeRunRequestSchema = z.object({
  backend: z.enum(ANALYSIS_BACKENDS),
});

export type AnalyzeRunRequest = z.infer<typeof analyzeRunRequestSchema>;
