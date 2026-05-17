"use client";

import { useState } from "react";
import { ScorecardDisplay } from "@/components/ScorecardDisplay";
import type { ScorecardScores } from "@/lib/types";

export default function ScorecardPage() {
  const [transcript, setTranscript] = useState("");
  const [scores, setScores] = useState<ScorecardScores | null>(null);
  const [source, setSource] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const analyze = async () => {
    const text = transcript.trim();
    if (!text || loading) return;

    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/scorecard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript: text }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error ?? "Scorecard request failed");
      }

      const data = await res.json();
      setScores(data.scores);
      setSource(data.source ?? "mock");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Analysis failed");
    } finally {
      setLoading(false);
    }
  };

  const loadSample = () => {
    setTranscript(
      `Founder: We're building AI Tank — a simulator where founders pitch to AI investors.
Marcus: What's your wedge against every other pitch coach?
Founder: Marcus as a persona with Groq, voice, and avatar in one local test stack.
Marcus: Show me paid pilots, not roadmap slides.
Founder: Hackathon MVP — targeting accelerators for $2k/mo per cohort.`
    );
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-white">Scorecard</h1>
        <p className="mt-1 text-slate-400">
          Paste your pitch transcript. Marcus grades the four pillars.
        </p>
      </div>

      <div className="space-y-3">
        <label
          htmlFor="transcript"
          className="text-xs font-medium uppercase tracking-wide text-slate-500"
        >
          Transcript
        </label>
        <textarea
          id="transcript"
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          rows={10}
          placeholder="Paste chat history or pitch notes…"
          className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-cyan-500/50 focus:outline-none"
        />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={analyze}
            disabled={loading || !transcript.trim()}
            className="rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-40"
          >
            {loading ? "Analyzing…" : "Analyze pitch"}
          </button>
          <button
            type="button"
            onClick={loadSample}
            className="rounded-xl border border-white/10 px-4 py-2.5 text-sm text-slate-300 hover:bg-white/5"
          >
            Load sample
          </button>
        </div>
      </div>

      {error && (
        <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {error}
        </p>
      )}

      {scores && <ScorecardDisplay scores={scores} source={source} />}
    </div>
  );
}
