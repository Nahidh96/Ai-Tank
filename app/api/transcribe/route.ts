import { NextResponse } from "next/server";
import { transcribeAudio, canTranscribe } from "@/lib/transcribe";

export async function POST(req: Request) {
  try {
    if (!canTranscribe()) {
      return NextResponse.json({
        ok: false,
        reason: "Add GROQ_API_KEY for speech-to-text",
        source: "mock",
      });
    }

    const form = await req.formData();
    const file = form.get("audio");
    if (!file || !(file instanceof Blob)) {
      return NextResponse.json(
        { ok: false, reason: "audio file is required" },
        { status: 400 }
      );
    }

    const mimeType = file.type || "audio/webm";
    const buffer = await file.arrayBuffer();

    if (buffer.byteLength < 1000) {
      return NextResponse.json({
        ok: false,
        reason: "Recording too short — hold the mic button longer.",
        source: "client",
      });
    }

    const result = await transcribeAudio(buffer, mimeType);
    return NextResponse.json(result);
  } catch (e) {
    console.error("/api/transcribe error:", e);
    return NextResponse.json({
      ok: false,
      reason: "Transcription failed",
      source: "error",
    });
  }
}
