"use client";

import {
  BEYOND_CHAT_ORIGIN,
  BEYOND_SERVER_HINT,
  BEYOND_VIDEO_HINT_PUBLIC,
} from "@/lib/beyond-help";
import { INVESTORS } from "@/lib/investors";
import type { InvestorAgent } from "@/lib/beyond";
import { PanelLiveKitTile } from "./PanelLiveKitTile";
import { PanelSeat, type SeatMode } from "./PanelSeat";

type Props = {
  agents: Record<string, InvestorAgent>;
  agentsLoading: boolean;
  isLive: boolean;
  statusMessage?: string;
  activeSpeakerId: string;
  pendingNextInvestorId?: string | null;
  isYouTalking: boolean;
  onSelectSpeaker: (investorId: string) => void;
};

/** All five Beyond Presence live videos visible. One is "on stage" at a time. */
export function PanelVideoGrid({
  agents,
  agentsLoading,
  isLive,
  statusMessage = "",
  activeSpeakerId,
  pendingNextInvestorId,
  isYouTalking,
  onSelectSpeaker,
}: Props) {
  if (agentsLoading) {
    return (
      <div className="flex h-[280px] items-center justify-center rounded-xl border border-white/10 bg-black/50">
        <p className="text-sm text-slate-400">Loading live avatar videos…</p>
      </div>
    );
  }

  const hasVideoAgents = Object.keys(agents).length > 0;

  if (!hasVideoAgents) {
    const hint =
      statusMessage ||
      (isLive
        ? "No Bey agents loaded yet — restart the dev server after editing .env.local."
        : "Could not connect to Beyond Presence. Check BEYOND_PRESENCE_API_KEY in .env.local and restart npm run dev.");

    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {INVESTORS.map((inv) => (
            <PanelSeat
              key={inv.id}
              investor={inv}
              mode={"idle" as SeatMode}
              amplitude={0}
            />
          ))}
        </div>
        <div className="space-y-2 rounded-xl border border-amber-400/25 bg-amber-500/[0.06] px-4 py-3 text-center">
          <p className="text-xs font-medium text-amber-200/95">{hint}</p>
          <p className="text-[11px] leading-relaxed text-amber-100/75">
            {BEYOND_VIDEO_HINT_PUBLIC}{" "}
            <a
              href={BEYOND_CHAT_ORIGIN}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-white underline decoration-amber-400/70 underline-offset-2 hover:decoration-white"
            >
              bey.chat
            </a>
          </p>
          <p className="text-[10px] leading-relaxed text-slate-500">
            {BEYOND_SERVER_HINT}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {INVESTORS.map((inv, index) => {
          const agent = agents[inv.id];
          const isActive = activeSpeakerId === inv.id;

          const isOnDeck = pendingNextInvestorId === inv.id;

          if (agent) {
            return (
              <PanelLiveKitTile
                key={inv.id}
                investorId={inv.id}
                agentId={agent.agentId}
                mode={
                  isActive && isYouTalking
                    ? "listening"
                    : isActive
                    ? "speaking"
                    : "idle"
                }
                connectDelayMs={index * 200}
                isActiveSpeaker={isActive}
                isOnDeck={isOnDeck}
                isYouTalking={isYouTalking && isActive}
                onSelect={() => onSelectSpeaker(inv.id)}
              />
            );
          }

          return (
            <button
              key={inv.id}
              type="button"
              onClick={() => onSelectSpeaker(inv.id)}
            >
              <PanelSeat
                investor={inv}
                mode={isActive ? "speaking" : "idle"}
                amplitude={0}
              />
            </button>
          );
        })}
      </div>

      <p className="text-center text-[11px] leading-relaxed text-slate-500">
        Pitch the investor on stage — after your first answer, whichever
        shark is the best fit for your next pitch will take over and ask the
        next question, just like real Shark Tank. Click any tile to override.
      </p>
    </div>
  );
}
