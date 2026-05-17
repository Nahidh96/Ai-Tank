import type { PitchPhase } from "@/lib/types";

const PHASES: PitchPhase[] = ["Pitch", "Grilling", "Verdict"];

const HINTS: Record<PitchPhase, string> = {
  Pitch: "Marcus opens. Lay out the wedge.",
  Grilling: "Specialists jump in based on what you say.",
  Verdict: "Demand the verdict — all 5 weigh in.",
};

type Props = {
  phase: PitchPhase;
};

export function PhaseLabel({ phase }: Props) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <span className="text-xs font-medium uppercase tracking-widest text-slate-500">
          Phase
        </span>
        <div className="flex rounded-lg border border-white/10 bg-black/40 p-1">
          {PHASES.map((p) => (
            <span
              key={p}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                p === phase
                  ? "bg-cyan-500/20 text-cyan-300"
                  : "text-slate-500"
              }`}
            >
              {p}
            </span>
          ))}
        </div>
      </div>
      <p className="text-[11px] text-slate-500">{HINTS[phase]}</p>
    </div>
  );
}
