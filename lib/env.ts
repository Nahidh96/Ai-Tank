/** Strip BOM / whitespace from .env values (common on Windows). */
function cleanEnv(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const trimmed = value.replace(/^\uFEFF/, "").trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

const BEY_KEY_NAMES = [
  "BEYOND_PRESENCE_API_KEY",
  "BEYOND_API_KEY",
  "BEY_API_KEY",
] as const;

export function getBeyondPresenceApiKey(): string | undefined {
  for (const name of BEY_KEY_NAMES) {
    const v = cleanEnv(process.env[name]);
    if (v) return v;
  }
  return undefined;
}

export function hasGroqKey(): boolean {
  return Boolean(cleanEnv(process.env.GROQ_API_KEY));
}

export function hasElevenLabsKey(): boolean {
  return Boolean(cleanEnv(process.env.ELEVENLABS_API_KEY));
}

export function hasBeyondPresenceKey(): boolean {
  return Boolean(getBeyondPresenceApiKey());
}

export function getBeyondAgentId(): string | undefined {
  return cleanEnv(process.env.BEYOND_AGENT_ID);
}

export function getLiveKitConfig():
  | { url: string; apiKey: string; apiSecret: string }
  | undefined {
  const url = cleanEnv(process.env.LIVEKIT_URL);
  const apiKey = cleanEnv(process.env.LIVEKIT_API_KEY);
  const apiSecret = cleanEnv(process.env.LIVEKIT_API_SECRET);
  if (!url || !apiKey || !apiSecret) return undefined;
  return { url, apiKey, apiSecret };
}

export function hasLiveKitConfig(): boolean {
  return Boolean(getLiveKitConfig());
}
