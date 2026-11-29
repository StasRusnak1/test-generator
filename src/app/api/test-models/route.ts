import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db/mongodb";
import { Test } from "@/models/Test";

export async function GET() {
  try {
    await connectToDatabase();

    const test = await Test.create({
      title: "Test MongoDB",
      topic: "Databases",
      description: "Simple test",
      difficulty: "easy",
      questionTypes: ["single_choice"],
      questionCount: 1,
      questions: [
        {
          id: "q1",
          type: "single_choice",
          text: "What is MongoDB?",
          options: ["Database", "Programming language", "Framework"],
          correctAnswers: ["Database"],
        },
      ],
    });

    return NextResponse.json(test);
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
