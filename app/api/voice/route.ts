import { NextResponse } from "next/server";
import { synthesizeSpeech } from "@/lib/elevenlabs";
import { hasElevenLabsKey } from "@/lib/env";
import { getInvestor } from "@/lib/investors";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      text?: string;
      investorId?: string;
      voiceId?: string;
    };
    const text = body.text?.trim();

    if (!text) {
      return NextResponse.json({ error: "text is required" }, { status: 400 });
    }

    if (!hasElevenLabsKey()) {
      return NextResponse.json({
        ok: false,
        reason: "ELEVENLABS_API_KEY not configured",
        source: "mock",
      });
    }

    const investor = body.investorId
      ? getInvestor(body.investorId)
      : undefined;
    const voiceId = body.voiceId?.trim() || investor?.elevenLabsVoiceId;

    const result = await synthesizeSpeech(
      text,
      voiceId,
      body.investorId
    );

    if (!result.ok) {
      return NextResponse.json({
        ok: false,
        reason: result.reason,
        source: "elevenlabs",
      });
    }

    return NextResponse.json({
      ok: true,
      audioBase64: result.audioBase64,
      mimeType: result.mimeType,
      voiceId: result.ok ? result.voiceIdUsed : (voiceId ?? null),
      investorId: body.investorId ?? null,
      source: "elevenlabs",
    });
  } catch (e) {
    console.error("/api/voice error:", e);
    return NextResponse.json({
      ok: false,
      reason: "Voice route failed",
      source: "error",
    });
  }
}
