import { NextResponse } from "next/server";
import { groqPanelInvestorEcho } from "@/lib/groq";
import { hasGroqKey } from "@/lib/env";
import { getInvestor } from "@/lib/investors";
import type { ChatMessage } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      investorId?: string;
      message?: string;
      history?: ChatMessage[];
    };

    const investorId = body.investorId?.trim();
    const message = body.message?.trim();
    if (!investorId || !getInvestor(investorId)) {
      return NextResponse.json(
        { ok: false, reason: "Valid investorId required" },
        { status: 400 }
      );
    }
    if (!message) {
      return NextResponse.json(
        { ok: false, reason: "message is required" },
        { status: 400 }
      );
    }

    const history = Array.isArray(body.history) ? body.history : [];
    const reply = await groqPanelInvestorEcho(investorId, message, history);

    return NextResponse.json({
      ok: true,
      reply,
      source: hasGroqKey() ? "groq" : "mock",
    });
  } catch (e) {
    console.error("/api/panel/investor-echo error:", e);
    return NextResponse.json(
      { ok: false, reason: "Investor echo route failed" },
      { status: 500 }
    );
  }
}
