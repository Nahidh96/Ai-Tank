"use client";

import { INVESTORS, getInvestor } from "@/lib/investors";
import { PanelSeat, type SeatMode } from "./PanelSeat";

type Props = {
  activeSpeaker?: string;
  activeInvestorIds: string[];
  isSpeaking: boolean;
  amplitude: number;
  panelListening: boolean;
  panelDeliberating: boolean;
  currentQuote?: string;
};

function seatMode(
  invId: string,
  activeSpeaker: string | undefined,
  activeSet: Set<string>,
  isSpeaking: boolean,
  panelListening: boolean,
  panelDeliberating: boolean
): SeatMode {
  if (isSpeaking && activeSpeaker === invId) return "speaking";
  if (isSpeaking && activeSet.has(invId)) return "speaking";
  if (panelListening) return "listening";
  if (panelDeliberating) return "deliberating";
  return "idle";
}

/** Full boardroom — all five investors visible; one voice at a time via ElevenLabs. */
export function PanelGrid({
  activeSpeaker,
  activeInvestorIds,
  isSpeaking,
  amplitude,
  panelListening,
  panelDeliberating,
  currentQuote,
}: Props) {
  const activeSet = new Set(activeInvestorIds);
  const quoteInvestor = activeSpeaker ? getInvestor(activeSpeaker) : undefined;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {INVESTORS.map((inv) => {
          const mode = seatMode(
            inv.id,
            activeSpeaker,
            activeSet,
            isSpeaking,
            panelListening,
            panelDeliberating
          );
          const isThisSpeaker = mode === "speaking";
          return (
            <PanelSeat
              key={inv.id}
              investor={inv}
              mode={mode}
              amplitude={isThisSpeaker ? amplitude : 0}
            />
          );
        })}
      </div>

      {currentQuote && isSpeaking && quoteInvestor && (
        <div
          className={`rounded-xl border border-white/10 bg-black/60 px-4 py-3 text-center backdrop-blur-sm ${quoteInvestor.color.border}`}
        >
          <p className={`text-sm leading-relaxed ${quoteInvestor.color.text}`}>
            <span className="font-semibold text-white">{quoteInvestor.short}:</span>{" "}
            &ldquo;{currentQuote}&rdquo;
          </p>
        </div>
      )}

      <p className="text-center text-[11px] text-slate-500">
        Full panel is live — pitch with the mic below. Investors respond one at a
        time in their own voice (no Start conversation needed).
      </p>
    </div>
  );
}
