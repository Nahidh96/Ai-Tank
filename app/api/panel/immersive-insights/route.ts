import { NextResponse } from "next/server";
import { groqImmersivePitchInsights } from "@/lib/groq";
import { hasGroqKey } from "@/lib/env";
import { getInvestor } from "@/lib/investors";
import type { ImmersivePitchInsights } from "@/lib/types";

export const dynamic = "force-dynamic";

type FounderTurn = { investorId: string; text: string };

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      founderTurns?: FounderTurn[];
      lastPitch?: string;
      addressedInvestorId?: string;
    };

    const founderTurns = Array.isArray(body.founderTurns)
      ? body.founderTurns.filter(
          (t) =>
            t &&
            typeof t.investorId === "string" &&
            typeof t.text === "string" &&
            t.text.trim()
        )
      : [];

    const lastPitch = body.lastPitch?.trim() ?? "";
    const addressedInvestorId = body.addressedInvestorId?.trim() ?? "";

    if (!lastPitch || !getInvestor(addressedInvestorId)) {
      return NextResponse.json(
        { ok: false, reason: "lastPitch and valid addressedInvestorId required" },
        { status: 400 }
      );
    }

    if (founderTurns.length === 0) {
      return NextResponse.json(
        { ok: false, reason: "founderTurns must include at least one pitch" },
        { status: 400 }
      );
    }

    const insights: ImmersivePitchInsights = await groqImmersivePitchInsights({
      founderTurns,
      lastPitch,
      addressedInvestorId,
    });

    return NextResponse.json({
      ok: true,
      insights,
      source: hasGroqKey() ? "groq" : "mock",
    });
  } catch (e) {
    console.error("/api/panel/immersive-insights error:", e);
    return NextResponse.json(
      { ok: false, reason: "Immersive insights failed" },
      { status: 500 }
    );
  }
}
