import { VOICE_FALLBACKS } from "./voice-fallbacks";

const DEFAULT_VOICE_ID = "pNInz6obpgDQGcFmaJgB";

export type VoiceResult =
  | { ok: true; audioBase64: string; mimeType: string; voiceIdUsed: string }
  | { ok: false; reason: string };

async function synthesizeWithVoice(
  apiKey: string,
  text: string,
  voiceId: string
): Promise<VoiceResult> {
  // Use the lowest-latency endpoint (output_format=mp3_22050_32 keeps the
  // payload tiny → smaller download → less time spent base64-encoding too).
  const res = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_22050_32`,
    {
      method: "POST",
      headers: {
        "xi-api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body: JSON.stringify({
        text: text.slice(0, 2500),
        // Flash v2.5 is ElevenLabs' fastest model (~75ms model latency vs
        // ~400ms for Turbo). Quality is still excellent for short speech.
        model_id: "eleven_flash_v2_5",
        voice_settings: { stability: 0.4, similarity_boost: 0.75 },
      }),
    }
  );

  if (!res.ok) {
    const err = await res.text();
    console.error("ElevenLabs error:", voiceId, res.status, err);
    return { ok: false, reason: `ElevenLabs failed (${res.status})` };
  }

  const buffer = await res.arrayBuffer();
  const audioBase64 = Buffer.from(buffer).toString("base64");
  return { ok: true, audioBase64, mimeType: "audio/mpeg", voiceIdUsed: voiceId };
}

export async function synthesizeSpeech(
  text: string,
  voiceIdOverride?: string,
  investorId?: string
): Promise<VoiceResult> {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  if (!apiKey) {
    return { ok: false, reason: "ELEVENLABS_API_KEY not configured" };
  }

  const candidates = [
    ...(voiceIdOverride?.trim() ? [voiceIdOverride.trim()] : []),
    ...(investorId ? (VOICE_FALLBACKS[investorId] ?? []) : []),
    process.env.ELEVENLABS_VOICE_ID?.trim(),
    DEFAULT_VOICE_ID,
    "21m00Tcm4TlvDq8ikWAM",
  ].filter((v, i, a): v is string => Boolean(v) && a.indexOf(v) === i);

  for (const voiceId of candidates) {
    const result = await synthesizeWithVoice(apiKey, text, voiceId);
    if (result.ok) return result;
  }

  return { ok: false, reason: "No ElevenLabs voice available for this investor" };
}
