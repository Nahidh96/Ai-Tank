import { NextResponse } from "next/server";
import { groqInvestorReply } from "@/lib/groq";
import { hasGroqKey } from "@/lib/env";
import {
  MARCUS_ID,
  inferPhase,
  pickSpecialist,
} from "@/lib/investors";
import type { ChatMessage, InvestorReply } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      message?: string;
      history?: ChatMessage[];
    };

    const message = body.message?.trim();
    if (!message) {
      return NextResponse.json(
        { error: "message is required" },
        { status: 400 }
      );
    }

    const history = Array.isArray(body.history) ? body.history : [];
    const userTurnsBefore = history.filter((m) => m.role === "user").length;
    const userTurnsNow = userTurnsBefore + 1;
    const phase = inferPhase(userTurnsNow);

    const responders: string[] = [MARCUS_ID];
    if (phase === "Grilling") {
      const specialist = pickSpecialist(message, userTurnsBefore);
      if (specialist.id !== MARCUS_ID) responders.push(specialist.id);
    }

    const historyForReply = [
      ...history,
      { role: "user" as const, content: message },
    ];
    const priorHistory = historyForReply.slice(0, -1);

    const replyResults = await Promise.all(
      responders.map(async (investorId) => ({
        investorId,
        content: await groqInvestorReply(
          investorId,
          message,
          priorHistory
        ),
      }))
    );

    const replies: InvestorReply[] = responders.map((investorId) => {
      const found = replyResults.find((r) => r.investorId === investorId);
      return {
        investorId,
        content: found?.content ?? "",
      };
    });

    return NextResponse.json({
      replies,
      phase,
      source: hasGroqKey() ? "groq" : "mock",
    });
  } catch (e) {
    console.error("/api/chat error:", e);
    return NextResponse.json(
      { error: "Failed to process chat" },
      { status: 500 }
    );
  }
}
