import mongoose, { type Types } from "mongoose";
import { connectToDatabase } from "@/lib/db/mongodb";
import type { GenerationRunRecord } from "@/lib/generation-runs/generation-run-record";
import { GenerationRun } from "@/models/GenerationRun";

type Id = Types.ObjectId | string;

/** Зберігає запуск; помилки запису не впливають на відповідь користувачу (повертає null). */
export async function saveGenerationRun(
  record: GenerationRunRecord,
  userId: Id,
): Promise<string | null> {
  try {
    await connectToDatabase();
    const doc = await GenerationRun.create({ ...record, userId });
    return doc._id.toString();
  } catch (error) {
    console.error("saveGenerationRun error:", error);
    return null;
  }
}

/** Для експериментів: збереження обов'язкове, тож помилка запису не ковтається */
export async function insertGenerationRun(
  record: GenerationRunRecord,
  userId: Id,
): Promise<string> {
  await connectToDatabase();
  const doc = await GenerationRun.create({ ...record, userId });
  return doc._id.toString();
}

/** Id запуску, якщо він існує й належить користувачу (опційно — лише заданого kind). */
export async function findOwnedGenerationRunId(
  runId: string | undefined,
  userId: Id,
  kind?: GenerationRunRecord["kind"],
): Promise<Types.ObjectId | null> {
  if (!runId || !mongoose.Types.ObjectId.isValid(runId)) {
    return null;
  }
  try {
    await connectToDatabase();
    const run = await GenerationRun.findOne(
      { _id: runId, userId, ...(kind ? { kind } : {}) },
      { _id: 1 },
    ).lean();
    return run ? run._id : null;
  } catch (error) {
    console.error("findOwnedGenerationRunId error:", error);
    return null;
  }
}

/** Встановлює savedTestId лише для першого збереженого тесту (канонічного). */
export async function linkSavedTest(runId: Id, testId: Id): Promise<void> {
  try {
    await GenerationRun.updateOne(
      { _id: runId, savedTestId: { $exists: false } },
      { $set: { savedTestId: testId } },
    );
  } catch (error) {
    console.error("linkSavedTest error:", error);
  }
}
