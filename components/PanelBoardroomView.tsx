"use client";

import { INVESTORS, getInvestor } from "@/lib/investors";

type Props = {
  focusInvestorId: string;
  panelListening?: boolean;
  height?: number;
};

/** Boardroom visual — no Bey iframes (avoids 5 simultaneous mic sessions). */
export function PanelBoardroomView({
  focusInvestorId,
  panelListening = false,
  height = 440,
}: Props) {
  const focus = getInvestor(focusInvestorId) ?? INVESTORS[0];

  return (
    <div
      className="relative flex flex-col items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-b from-slate-900 via-slate-950 to-black px-6"
      style={{ height }}
    >
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_20%,rgba(34,211,238,0.1),transparent_55%)]"
        aria-hidden
      />

      <p className="mb-6 text-center text-[10px] font-bold uppercase tracking-[0.25em] text-slate-500">
        The boardroom
      </p>

      <div className="mb-6 flex justify-center gap-2 sm:gap-3">
        {INVESTORS.map((inv) => {
          const isFocus = inv.id === focusInvestorId;
          return (
            <div
              key={inv.id}
              className={`flex flex-col items-center transition-all duration-300 ${
                isFocus ? "scale-110" : "scale-90 opacity-50"
              }`}
            >
              <div
                className={`flex items-center justify-center rounded-full bg-gradient-to-br font-bold text-slate-950 ${inv.color.gradient} ${
                  isFocus ? "h-16 w-16 text-lg ring-2 ring-cyan-400/50" : "h-10 w-10 text-xs"
                } ${panelListening && isFocus ? "panel-listen-pulse" : ""}`}
              >
                {inv.short.slice(0, 2)}
              </div>
              {isFocus && (
                <span className="mt-2 text-[10px] font-semibold text-white">
                  {inv.short}
                </span>
              )}
            </div>
          );
        })}
      </div>

      <div className="text-center">
        <p className="text-lg font-semibold text-white">{focus.name}</p>
        <p className="text-sm text-slate-400">{focus.title}</p>
        <p className="mt-4 max-w-sm text-sm text-slate-400">
          {panelListening
            ? "Pitch into the mic below — the full panel is listening."
            : "Use Start your pitch below. Each investor will speak in turn with their own voice."}
        </p>
      </div>
    </div>
  );
}
