import { NextResponse } from "next/server";
import {
  hasBeyondPresenceKey,
  hasElevenLabsKey,
  hasGroqKey,
} from "@/lib/env";
import { getAvatarStatus } from "@/lib/beyond";

export const dynamic = "force-dynamic";

export async function GET() {
  let beyondPresence = hasBeyondPresenceKey();

  if (beyondPresence) {
    try {
      const avatar = await getAvatarStatus();
      beyondPresence =
        avatar.mode === "live" || Object.keys(avatar.agents).length > 0;
    } catch {
      beyondPresence = false;
    }
  }

  return NextResponse.json(
    {
      groq: hasGroqKey(),
      elevenlabs: hasElevenLabsKey(),
      beyondPresence,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
