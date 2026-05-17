import { NextResponse } from "next/server";
import { groqVerdicts } from "@/lib/groq";
import { hasGroqKey } from "@/lib/env";
import type { ChatMessage } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { history?: ChatMessage[] };
    const history = Array.isArray(body.history) ? body.history : [];

    if (history.length === 0) {
      return NextResponse.json(
        { error: "history is required" },
        { status: 400 }
      );
    }

    const verdicts = await groqVerdicts(history);

    return NextResponse.json({
      verdicts,
      source: hasGroqKey() ? "groq" : "mock",
    });
  } catch (e) {
    console.error("/api/verdict error:", e);
    return NextResponse.json(
      { error: "Failed to generate verdicts" },
      { status: 500 }
    );
  }
}
