import { INVESTORS } from "./investors";

/** Try in order until ElevenLabs accepts the voice id. */
export const VOICE_FALLBACKS: Record<string, string[]> = Object.fromEntries(
  INVESTORS.map((inv) => [
    inv.id,
    [
      inv.elevenLabsVoiceId,
      "21m00Tcm4TlvDq8ikWAM", // Rachel — widely available preset
      "pNInz6obpgDQGcFmaJgB", // Adam
      "EXAVITQu4vr4xnSDxMaL", // Bella
    ],
  ])
);
