import { connectToDatabase } from "@/lib/db/mongodb";
import { getCurrentUser } from "@/lib/auth/get-user-from-request";
import { errorResponse, successResponse } from "@/lib/utils/api-response";
import { Result } from "@/models/Result";
import type { ResultListItem } from "@/types/results";

export async function GET() {
  try {
    await connectToDatabase();

    const currentUser = await getCurrentUser();

    if (!currentUser) {
      return errorResponse("Неавторизовано", 401);
    }

    const docs = await Result.find({ userId: currentUser._id })
      .sort({ createdAt: -1 })
      .populate("testId", "title topic section")
      .lean();

    const list: ResultListItem[] = docs.map((doc) => {
      const raw = doc.testId;
      const hasTest =
        raw != null &&
        typeof raw === "object" &&
        "title" in raw &&
        typeof (raw as { title?: unknown }).title === "string";

      const testDoc = hasTest
        ? (raw as {
            _id: unknown;
            title: string;
            topic?: string;
            section?: string;
          })
        : null;

      return {
        _id: String(doc._id),
        testId: testDoc?._id != null ? String(testDoc._id) : String(doc.testId),
        test: testDoc
          ? {
              _id: String(testDoc._id),
              title: testDoc.title,
              topic: String(testDoc.topic ?? ""),
              section: String(testDoc.section ?? ""),
            }
          : null,
        score: doc.score,
        totalQuestions: doc.totalQuestions,
        percentage: doc.percentage,
        timeSpent: doc.timeSpent ?? 0,
        createdAt:
          doc.createdAt instanceof Date
            ? doc.createdAt.toISOString()
            : String(doc.createdAt),
      };
    });

    return successResponse(list);
  } catch (error) {
    console.error("GET /api/results error:", error);
    return errorResponse("Failed to fetch results");
  }
}
