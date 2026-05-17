import type { ScorecardScores } from "@/lib/types";

const METRICS: {
  key: keyof Omit<ScorecardScores, "summary">;
  label: string;
}[] = [
  { key: "pitchClarity", label: "Pitch clarity" },
  { key: "marketCredibility", label: "Market credibility" },
  { key: "financialDefensibility", label: "Financial defensibility" },
  { key: "founderConviction", label: "Founder conviction" },
];

type Props = {
  scores: ScorecardScores;
  source: string;
};

export function ScorecardDisplay({ scores, source }: Props) {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        {METRICS.map(({ key, label }) => (
          <div
            key={key}
            className="rounded-xl border border-white/10 bg-white/5 p-4"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm text-slate-400">{label}</span>
              <span className="text-lg font-bold text-cyan-300">
                {scores[key]}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 transition-all"
                style={{ width: `${scores[key]}%` }}
              />
            </div>
          </div>
        ))}
      </div>
      <div className="rounded-xl border border-white/10 bg-black/30 p-4">
        <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">
          Marcus verdict
        </p>
        <p className="text-sm leading-relaxed text-slate-200">{scores.summary}</p>
      </div>
      <p className="text-xs text-slate-500">
        Analysis source:{" "}
        <span className="text-slate-400">
          {source === "groq" ? "Groq (live)" : "Mock"}
        </span>
      </p>
    </div>
  );
}
