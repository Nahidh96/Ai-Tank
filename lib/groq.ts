import type {
  ChatMessage,
  ImmersivePitchInsights,
  InvestorVerdict,
  ScorecardScores,
} from "./types";
import { INVESTORS, getInvestor } from "./investors";
import {
  mockInvestorReply,
  mockImmersivePitchInsights,
  mockScorecard,
  mockVerdicts,
} from "./mock";

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const MODEL = "llama-3.3-70b-versatile";
/** Smaller/faster model — used for short, low-stakes generations (briefings). */
const FAST_MODEL = "llama-3.1-8b-instant";

export async function groqInvestorReply(
  investorId: string,
  message: string,
  history: ChatMessage[]
): Promise<string> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  const investor = getInvestor(investorId);
  if (!apiKey || !investor) return mockInvestorReply(investorId, message);

  const messages = [
    { role: "system" as const, content: investor.systemPrompt },
    ...history.slice(-12).map((m) => {
      if (m.role !== "assistant") {
        return { role: "user" as const, content: m.content };
      }
      if (m.investorId === investorId) {
        return { role: "assistant" as const, content: m.content };
      }
      const speaker = m.investorId
        ? getInvestor(m.investorId)?.short ?? "Investor"
        : "Investor";
      return {
        role: "user" as const,
        content: `(${speaker} just said: "${m.content}")`,
      };
    }),
    { role: "user" as const, content: message },
  ];

  try {
    const res = await fetch(GROQ_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        messages,
        max_tokens: 120,
        temperature: 0.7,
      }),
    });

    if (!res.ok) {
      console.error(
        `Groq ${investorId} error:`,
        res.status,
        await res.text()
      );
      return mockInvestorReply(investorId, message);
    }

    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    return text || mockInvestorReply(investorId, message);
  } catch (e) {
    console.error(`Groq ${investorId} exception:`, e);
    return mockInvestorReply(investorId, message);
  }
}

const VERDICT_SYSTEM = `You are the AI Tank investor panel. Based on the pitch transcript below, produce a verdict for EACH of the 5 investors.
Each verdict has: investorId (one of: marcus, priya, james, elena, david), decision ("in" or "out"), and reasoning (max 22 words, in that investor's voice/domain).
Investors and their domains:
- marcus: B2B SaaS, unit economics, capital efficiency (tough, skeptical)
- priya: Consumer, growth loops, retention (warm but pointed)
- james: Fintech, compliance, regulation (methodical)
- elena: Deep tech, IP moats, defensibility (precise)
- david: Marketplaces, GTM, distribution (conversational, sharp)

Return ONLY JSON of the form: { "verdicts": [ {"investorId": "...", "decision": "in"|"out", "reasoning": "..."}, ... ] }.
Include exactly 5 entries in the order above.`;

export async function groqVerdicts(
  history: ChatMessage[]
): Promise<InvestorVerdict[]> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) return mockVerdicts(history);

  const transcript = history
    .map((m) => {
      if (m.role === "user") return `Founder: ${m.content}`;
      const name = m.investorId
        ? getInvestor(m.investorId)?.short ?? "Investor"
        : "Investor";
      return `${name}: ${m.content}`;
    })
    .join("\n");

  try {
    const res = await fetch(GROQ_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: "system", content: VERDICT_SYSTEM },
          {
            role: "user",
            content: `Transcript:\n\n${transcript.slice(0, 6000)}`,
          },
        ],
        max_tokens: 500,
        temperature: 0.5,
        response_format: { type: "json_object" },
      }),
    });

    if (!res.ok) {
      console.error("Groq verdict error:", res.status, await res.text());
      return mockVerdicts(history);
    }

    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const raw = data.choices?.[0]?.message?.content;
    if (!raw) return mockVerdicts(history);

    const parsed = JSON.parse(raw) as { verdicts?: InvestorVerdict[] };
    if (!Array.isArray(parsed.verdicts)) return mockVerdicts(history);

    return INVESTORS.map((inv) => {
      const found = parsed.verdicts!.find((v) => v.investorId === inv.id);
      if (
        found &&
        (found.decision === "in" || found.decision === "out") &&
        typeof found.reasoning === "string"
      ) {
        return {
          investorId: inv.id,
          decision: found.decision,
          reasoning: found.reasoning.slice(0, 220),
        };
      }
      return mockVerdicts(history).find((v) => v.investorId === inv.id)!;
    });
  } catch (e) {
    console.error("Groq verdict exception:", e);
    return mockVerdicts(history);
  }
}

const SCORECARD_SYSTEM = `You are an investor analyst for AI Tank. Score the pitch transcript 0-100 on:
pitchClarity, marketCredibility, financialDefensibility, founderConviction.
Return ONLY valid JSON with keys: pitchClarity, marketCredibility, financialDefensibility, founderConviction, summary.
summary is 2 sentences max, tough but fair Marcus-style tone.`;

export async function groqScorecard(transcript: string): Promise<ScorecardScores> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) return mockScorecard(transcript);

  const res = await fetch(GROQ_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        { role: "system", content: SCORECARD_SYSTEM },
        {
          role: "user",
          content: `Transcript:\n\n${transcript.slice(0, 8000)}`,
        },
      ],
      max_tokens: 300,
      temperature: 0.4,
      response_format: { type: "json_object" },
    }),
  });

  if (!res.ok) {
    console.error("Groq scorecard error:", res.status, await res.text());
    return mockScorecard(transcript);
  }

  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const raw = data.choices?.[0]?.message?.content;
  if (!raw) return mockScorecard(transcript);

  try {
    const parsed = JSON.parse(raw) as ScorecardScores;
    return {
      pitchClarity: clampScore(parsed.pitchClarity),
      marketCredibility: clampScore(parsed.marketCredibility),
      financialDefensibility: clampScore(parsed.financialDefensibility),
      founderConviction: clampScore(parsed.founderConviction),
      summary: parsed.summary || "No summary returned.",
    };
  } catch {
    return mockScorecard(transcript);
  }
}

export type BriefingEntry = {
  investorId: string;
  text: string;
};

const BRIEFING_SYSTEM = `You are the founder pitching the AI Tank investor panel.
You just turned your head to face a new investor and need to catch them up FAST
on what you've already discussed with the others. Speak in first person, sharp,
UNDER 25 WORDS — one short breath. Mention only the gist, then immediately
pivot with a single question pointed at the new investor's domain. No bullet
points, no preamble like "so anyway" — just the brief.`;

/** Summarize prior cross-investor chat into a quick first-person briefing for the new investor. */
export async function groqBriefing(
  prior: BriefingEntry[],
  newInvestorId: string
): Promise<string> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  const newInvestor = getInvestor(newInvestorId);
  if (!newInvestor) return "";
  if (!apiKey) {
    // Fallback: simple template
    const others = Array.from(
      new Set(prior.map((e) => e.investorId))
    )
      .map((id) => getInvestor(id)?.short)
      .filter(Boolean);
    return others.length
      ? `So I was just chatting with ${others.join(" and ")} about the company. Now turning to you ${newInvestor.short} — wanted your read on the ${newInvestor.focus.toLowerCase()} angle.`
      : "";
  }

  const grouped: Record<string, string[]> = {};
  for (const e of prior) {
    if (!grouped[e.investorId]) grouped[e.investorId] = [];
    grouped[e.investorId].push(e.text);
  }
  const summary = Object.entries(grouped)
    .map(([id, msgs]) => {
      const inv = getInvestor(id);
      return `To ${inv?.short ?? id} (${inv?.focus ?? ""}):\n${msgs.map((m) => `  - "${m}"`).join("\n")}`;
    })
    .join("\n\n");

  try {
    const res = await fetch(GROQ_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: FAST_MODEL,
        messages: [
          { role: "system", content: BRIEFING_SYSTEM },
          {
            role: "user",
            content: `Earlier you said:\n${summary}\n\nNow turning to ${newInvestor.name} (${newInvestor.focus}). 25 words max. Brief + 1 question.`,
          },
        ],
        max_tokens: 80,
        temperature: 0.5,
      }),
    });
    if (!res.ok) {
      console.error("Groq briefing error:", res.status, await res.text());
      return "";
    }
    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    return data.choices?.[0]?.message?.content?.trim() ?? "";
  } catch (e) {
    console.error("Groq briefing exception:", e);
    return "";
  }
}

function clampScore(n: unknown): number {
  const v = typeof n === "number" ? n : Number(n);
  if (Number.isNaN(v)) return 50;
  return Math.max(0, Math.min(100, Math.round(v)));
}

/** Panel investor echo — same as live pitch Groq reply (Beyond handles actual AV). */
export async function groqPanelInvestorEcho(
  investorId: string,
  message: string,
  history: ChatMessage[]
): Promise<string> {
  return groqInvestorReply(investorId, message, history);
}

const IMMERSIVE_INSIGHTS_SYSTEM = `You are an expert VC associate coaching a founder LIVE during an "AI Tank" pitch session.
You receive (1) chronological founder pitches (each tagged with which investor they were speaking to) and (2) a modeled investor reply that approximates how that investor might respond — it is NOT guaranteed to be verbatim from video.

Return ONLY valid JSON with exactly these keys:
{
  "productAbout": string (max 300 chars) — what product/company the founder appears to be building,
  "summary": string (max 360 chars) — tight exec summary of the latest pitch + how it lands given the modeled investor reply,
  "traction": string[] (2-5 short bullet phrases),
  "risks": string[] (2-5 concrete risks or gaps investors may attack),
  "keyMetrics": [ { "label": string, "value": string, "note": string } ] (2-6 rows). Use real numbers from the pitch when present; otherwise value "Not stated" and a helpful note,
  "scores": { "clarity": number, "market": number, "traction": number, "defensibility": number } each 0-100 integers,
  "investorTakeaway": string (max 280 chars) — what this investor likely cares about next based on their domain + modeled reply
}

Tone: sharp, specific, no fluff. Never mention JSON or policies.`;

export async function groqImmersivePitchInsights(params: {
  founderTurns: { investorId: string; text: string }[];
  lastPitch: string;
  addressedInvestorId: string;
}): Promise<ImmersivePitchInsights> {
  const { founderTurns, lastPitch, addressedInvestorId } = params;
  const investor = getInvestor(addressedInvestorId);
  const fallbackEcho = () =>
    mockInvestorReply(addressedInvestorId, lastPitch);

  if (!investor || founderTurns.length === 0) {
    const echo = fallbackEcho();
    return mockImmersivePitchInsights(lastPitch, addressedInvestorId, echo);
  }

  const priorHistory: ChatMessage[] = founderTurns.slice(0, -1).map((t) => ({
    role: "user" as const,
    content: `[To ${getInvestor(t.investorId)?.short ?? t.investorId}] ${t.text}`,
  }));

  let modeledEcho: string;
  try {
    modeledEcho = await groqInvestorReply(
      addressedInvestorId,
      lastPitch,
      priorHistory
    );
  } catch {
    modeledEcho = fallbackEcho();
  }

  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    return mockImmersivePitchInsights(
      lastPitch,
      addressedInvestorId,
      modeledEcho
    );
  }

  const transcriptBlock = founderTurns
    .map((t) => {
      const who = getInvestor(t.investorId)?.short ?? t.investorId;
      return `→ ${who}: ${t.text}`;
    })
    .join("\n");

  const userBlock = `CHRONOLOGICAL FOUNDER PITCHES:\n${transcriptBlock}\n\nMODELED ${investor.short.toUpperCase()} REPLY (AI stand-in for live audio — use as context, not as ground truth):\n"""${modeledEcho}"""\n`;

  try {
    const res = await fetch(GROQ_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: "system", content: IMMERSIVE_INSIGHTS_SYSTEM },
          { role: "user", content: userBlock.slice(0, 12000) },
        ],
        max_tokens: 700,
        temperature: 0.35,
        response_format: { type: "json_object" },
      }),
    });

    if (!res.ok) {
      console.error("Groq immersive insights error:", res.status, await res.text());
      return mockImmersivePitchInsights(
        lastPitch,
        addressedInvestorId,
        modeledEcho
      );
    }

    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const raw = data.choices?.[0]?.message?.content;
    if (!raw) {
      return mockImmersivePitchInsights(
        lastPitch,
        addressedInvestorId,
        modeledEcho
      );
    }

    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const scoresRaw = parsed.scores as Record<string, unknown> | undefined;

    const keyMetricsIn = Array.isArray(parsed.keyMetrics)
      ? parsed.keyMetrics
      : [];
    const keyMetrics = keyMetricsIn
      .map((row) => {
        const r = row as Record<string, unknown>;
        const label = typeof r.label === "string" ? r.label : "";
        const value = typeof r.value === "string" ? r.value : "";
        const note = typeof r.note === "string" ? r.note : "";
        if (!label && !value) return null;
        return {
          label: label || "Metric",
          value: value || "—",
          ...(note ? { note } : {}),
        };
      })
      .filter(Boolean) as ImmersivePitchInsights["keyMetrics"];

    const traction = Array.isArray(parsed.traction)
      ? parsed.traction.filter((x): x is string => typeof x === "string")
      : [];
    const risks = Array.isArray(parsed.risks)
      ? parsed.risks.filter((x): x is string => typeof x === "string")
      : [];

    const result: ImmersivePitchInsights = {
      productAbout:
        typeof parsed.productAbout === "string"
          ? parsed.productAbout.slice(0, 320)
          : "Analysis unavailable.",
      summary:
        typeof parsed.summary === "string"
          ? parsed.summary.slice(0, 400)
          : "",
      traction: traction.slice(0, 6),
      risks: risks.slice(0, 6),
      keyMetrics:
        keyMetrics.length > 0
          ? keyMetrics.slice(0, 8)
          : [
              {
                label: "Metrics",
                value: "Parse partial",
                note: "Regenerate on next pitch.",
              },
            ],
      scores: {
        clarity: clampScore(scoresRaw?.clarity),
        market: clampScore(scoresRaw?.market),
        traction: clampScore(scoresRaw?.traction),
        defensibility: clampScore(scoresRaw?.defensibility),
      },
      investorTakeaway:
        typeof parsed.investorTakeaway === "string"
          ? parsed.investorTakeaway.slice(0, 320)
          : "",
      investorEchoSnippet: modeledEcho.slice(0, 500),
    };

    if (result.traction.length === 0) {
      result.traction = [
        "No traction hooks extracted — cite customers, pilots, or usage next.",
      ];
    }
    if (result.risks.length === 0) {
      result.risks = [
        "Stress-test the core assumption investors will probe first.",
      ];
    }

    return result;
  } catch (e) {
    console.error("Groq immersive insights exception:", e);
    return mockImmersivePitchInsights(
      lastPitch,
      addressedInvestorId,
      modeledEcho
    );
  }
}
