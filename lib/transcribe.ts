import { hasGroqKey } from "./env";

const GROQ_TRANSCRIBE_URL =
  "https://api.groq.com/openai/v1/audio/transcriptions";
const MODEL = "whisper-large-v3-turbo";

const PITCH_PROMPT =
  "Startup founder pitching investors on AI Tank. Business terms: SaaS, MRR, ARR, churn, GTM, fintech, marketplace, viral growth.";

export type TranscribeResult =
  | { ok: true; text: string; source: "groq" | "mock" }
  | { ok: false; reason: string; source: string };

export async function transcribeAudio(
  audioBuffer: ArrayBuffer,
  mimeType: string
): Promise<TranscribeResult> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      reason: "GROQ_API_KEY required for speech-to-text",
      source: "mock",
    };
  }

  const ext = mimeType.includes("webm")
    ? "webm"
    : mimeType.includes("mp4")
    ? "mp4"
    : mimeType.includes("ogg")
    ? "ogg"
    : "wav";

  const blob = new Blob([audioBuffer], { type: mimeType });
  const form = new FormData();
  form.append("file", blob, `pitch.${ext}`);
  form.append("model", MODEL);
  form.append("language", "en");
  form.append("response_format", "json");
  form.append("temperature", "0");
  form.append("prompt", PITCH_PROMPT);

  try {
    const res = await fetch(GROQ_TRANSCRIBE_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
    });

    if (!res.ok) {
      const err = await res.text();
      console.error("Groq transcribe error:", res.status, err);
      return {
        ok: false,
        reason: `Transcription failed (${res.status})`,
        source: "groq",
      };
    }

    const data = (await res.json()) as { text?: string };
    const text = data.text?.trim();
    if (!text) {
      return {
        ok: false,
        reason: "No speech detected — try again closer to the mic.",
        source: "groq",
      };
    }

    return { ok: true, text, source: "groq" };
  } catch (e) {
    console.error("Transcribe exception:", e);
    return {
      ok: false,
      reason: "Transcription service unavailable",
      source: "groq",
    };
  }
}

export function canTranscribe(): boolean {
  return hasGroqKey();
}
