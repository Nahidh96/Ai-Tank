import { NextResponse } from "next/server";
import { groqScorecard } from "@/lib/groq";
import { hasGroqKey } from "@/lib/env";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { transcript?: string };
    const transcript = body.transcript?.trim();

    if (!transcript) {
      return NextResponse.json(
        { error: "transcript is required" },
        { status: 400 }
      );
    }

    const scores = await groqScorecard(transcript);

    return NextResponse.json({
      scores,
      source: hasGroqKey() ? "groq" : "mock",
    });
  } catch (e) {
    console.error("/api/scorecard error:", e);
    return NextResponse.json(
      { error: "Failed to generate scorecard" },
      { status: 500 }
    );
  }
}
