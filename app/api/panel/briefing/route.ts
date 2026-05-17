import { NextResponse } from "next/server";
import { groqBriefing, type BriefingEntry } from "@/lib/groq";
import { getInvestor } from "@/lib/investors";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      transcript?: BriefingEntry[];
      newInvestorId?: string;
    };

    const newInvestorId = body.newInvestorId?.trim();
    if (!newInvestorId || !getInvestor(newInvestorId)) {
      return NextResponse.json(
        { ok: false, reason: "Valid newInvestorId required" },
        { status: 400 }
      );
    }

    const transcript = Array.isArray(body.transcript) ? body.transcript : [];
    if (transcript.length === 0) {
      return NextResponse.json({ ok: true, briefing: "" });
    }

    const briefing = await groqBriefing(transcript, newInvestorId);
    return NextResponse.json({ ok: true, briefing });
  } catch (e) {
    console.error("/api/panel/briefing error:", e);
    return NextResponse.json(
      { ok: false, reason: "Briefing route failed" },
      { status: 500 }
    );
  }
}
