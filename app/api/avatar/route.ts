import { NextResponse } from "next/server";
import { getAvatarStatus } from "@/lib/beyond";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const status = await getAvatarStatus();
    return NextResponse.json(status, {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    });
  } catch (e) {
    console.error("/api/avatar error:", e);
    return NextResponse.json(
      {
        mode: "mock" as const,
        message: "Avatar service error — using static fallback.",
        agents: {},
      },
      {
        status: 500,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }
}
