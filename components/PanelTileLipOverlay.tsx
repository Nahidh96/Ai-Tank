"use client";

import { getInvestor } from "@/lib/investors";

type Props = {
  investorId: string;
  amplitude: number;
  quote?: string;
  visible: boolean;
};

/** Mouth + label driven by ElevenLabs amplitude (Bey video stays muted). */
export function PanelTileLipOverlay({
  investorId,
  amplitude,
  quote,
  visible,
}: Props) {
  if (!visible) return null;

  const investor = getInvestor(investorId);
  if (!investor) return null;

  const mouthScale = 1 + Math.min(1.8, amplitude * 4.5);
  const glow = 0.2 + amplitude * 0.65;

  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden rounded-xl">
      <div
        className="absolute inset-0 ring-2 ring-inset ring-cyan-400/50"
        style={{
          boxShadow: `inset 0 0 ${20 + amplitude * 36}px rgba(34,211,238,${glow})`,
        }}
      />

      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent pb-2 pt-10">
        <p
          className={`mx-2 text-center text-[9px] font-bold uppercase tracking-widest ${investor.color.text}`}
        >
          Speaking · {investor.short}
        </p>

        <div className="relative mx-auto mt-2 flex h-8 w-20 items-end justify-center">
          <span
            className={`rounded-full bg-gradient-to-br ${investor.color.gradient} opacity-90`}
            style={{
              width: `${10 + amplitude * 14}px`,
              height: `${3 + amplitude * 9}px`,
              transform: `scaleY(${mouthScale})`,
              transition: "transform 50ms linear, width 50ms linear, height 50ms linear",
              boxShadow: `0 0 ${8 + amplitude * 16}px rgba(34,211,238,${glow})`,
            }}
          />
        </div>

        {quote && (
          <p
            className={`mx-2 mt-1.5 line-clamp-2 text-center text-[10px] leading-snug ${investor.color.text}`}
          >
            &ldquo;{quote}&rdquo;
          </p>
        )}
      </div>
    </div>
  );
}
