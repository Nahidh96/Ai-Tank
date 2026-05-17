import { NextResponse } from "next/server";
import { createBeyCall, getAvatarStatus } from "@/lib/beyond";
import { hasBeyondPresenceKey } from "@/lib/env";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!hasBeyondPresenceKey()) {
    return NextResponse.json(
      { ok: false, reason: "BEYOND_PRESENCE_API_KEY not configured" },
      { status: 400 }
    );
  }

  try {
    const body = (await req.json()) as { investorId?: string };
    const investorId = body.investorId?.trim();
    if (!investorId) {
      return NextResponse.json(
        { ok: false, reason: "investorId is required" },
        { status: 400 }
      );
    }

    const status = await getAvatarStatus();
    const agent = status.agents[investorId];
    if (!agent) {
      return NextResponse.json(
        { ok: false, reason: `No Bey agent for investor ${investorId}` },
        { status: 404 }
      );
    }

    const call = await createBeyCall(agent.agentId);
    if (!call) {
      return NextResponse.json(
        { ok: false, reason: "Could not create Bey call" },
        { status: 502 }
      );
    }

    return NextResponse.json({ ok: true, ...call });
  } catch (e) {
    console.error("/api/bey/call error:", e);
    const detail =
      e instanceof Error ? e.message.trim().slice(0, 280) : String(e).slice(0, 280);
    const reason =
      detail && detail !== "{}" ? `Bey call failed: ${detail}` : "Bey call route failed";
    return NextResponse.json({ ok: false, reason }, { status: 500 });
  }
}
