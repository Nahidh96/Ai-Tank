"use client";

import { useEffect, useState } from "react";
import { releasePanelLiveKitRooms } from "@/lib/panel-livekit-pool";
import { ChatPanel } from "@/components/ChatPanel";
import { InvestorCards } from "@/components/InvestorCards";
import { InvestorAvatar } from "@/components/InvestorAvatar";
import { PanelStage } from "@/components/PanelStage";
import { ServiceStatus } from "@/components/ServiceStatus";
import type { InvestorVerdict, PitchPhase } from "@/lib/types";

type ViewMode = "standard" | "live-pitch";

export default function HomePage() {
  const [viewMode, setViewMode] = useState<ViewMode>("live-pitch");
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [amplitude, setAmplitude] = useState(0);
  const [activeInvestors, setActiveInvestors] = useState<string[]>([]);
  const [activeSpeaker, setActiveSpeaker] = useState<string | undefined>(
    undefined
  );
  const [phase, setPhase] = useState<PitchPhase>("Pitch");
  const [verdicts, setVerdicts] = useState<InvestorVerdict[] | null>(null);
  const [panelListening, setPanelListening] = useState(false);
  const [panelDeliberating, setPanelDeliberating] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);

  useEffect(() => {
    if (viewMode !== "live-pitch") {
      void releasePanelLiveKitRooms();
    }
  }, [viewMode]);

  const inCount = verdicts?.filter((v) => v.decision === "in").length ?? 0;
  const outCount = verdicts?.filter((v) => v.decision === "out").length ?? 0;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
            AI Tank
          </h1>
          <p className="mt-1 text-slate-400">
            Face the panel. Pitch live — they listen, deliberate, and respond.
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <ServiceStatus />
          <div className="flex rounded-lg border border-white/10 bg-black/40 p-1">
            <button
              type="button"
              onClick={() => setViewMode("live-pitch")}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === "live-pitch"
                  ? "bg-cyan-500/20 text-cyan-300"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Live pitch room
            </button>
            <button
              type="button"
              onClick={() => setViewMode("standard")}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === "standard"
                  ? "bg-cyan-500/20 text-cyan-300"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Classic view
            </button>
          </div>
        </div>
      </div>

      {viewMode === "standard" && (
        <InvestorCards
          activeInvestorIds={activeInvestors}
          verdicts={verdicts ?? undefined}
          panelListening={panelListening}
          panelDeliberating={panelDeliberating}
        />
      )}

      {verdicts && (
        <div
          className={`rounded-xl border p-4 ${
            inCount > outCount
              ? "border-emerald-400/40 bg-emerald-500/10"
              : inCount === outCount
              ? "border-amber-400/40 bg-amber-500/10"
              : "border-rose-400/40 bg-rose-500/10"
          }`}
        >
          <p className="text-xs font-bold uppercase tracking-widest text-white/70">
            Panel verdict · {phase}
          </p>
          <p className="mt-1 text-2xl font-bold text-white">
            {inCount} IN · {outCount} OUT
          </p>
          <p className="mt-1 text-sm text-slate-300">
            {inCount === 5
              ? "Clean sweep — every investor wants a piece."
              : inCount > outCount
              ? "Majority committed. You have a round forming."
              : inCount === outCount
              ? "Split panel. The lead's decision will set the deal."
              : inCount === 0
              ? "No takers. Back to the deck."
              : "Most passed. The believers will want better terms."}
          </p>
        </div>
      )}

      {viewMode === "live-pitch" ? (
        <div className="space-y-6">
          <PanelStage onPitchError={setVoiceNote} />

          {voiceNote && (
            <p className="text-center text-xs text-amber-400/90">{voiceNote}</p>
          )}

          {verdicts && (
            <InvestorCards
              activeInvestorIds={[]}
              verdicts={verdicts}
              panelDeliberating={false}
            />
          )}
        </div>
      ) : (
        <div className="grid gap-8 lg:grid-cols-2">
          <section>
            <h2 className="mb-4 text-sm font-semibold uppercase tracking-widest text-slate-500">
              Live pitch
            </h2>
            <ChatPanel
              onSpeakingChange={setIsSpeaking}
              onAmplitude={setAmplitude}
              onActiveInvestorsChange={setActiveInvestors}
              onActiveSpeakerChange={setActiveSpeaker}
              onPhaseChange={setPhase}
              onVerdicts={setVerdicts}
              onPitchRecordingChange={setPanelListening}
              onPanelBusyChange={setPanelDeliberating}
            />
          </section>
          <section>
            <h2 className="mb-4 text-sm font-semibold uppercase tracking-widest text-slate-500">
              {activeSpeaker ? "Speaking now" : "Panel"}
            </h2>
            <InvestorAvatar
              activeInvestorId={activeSpeaker}
              isSpeaking={isSpeaking}
              amplitude={amplitude}
            />
          </section>
        </div>
      )}
    </div>
  );
}
