import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const envPath = resolve(process.cwd(), ".env.local");
const env = Object.fromEntries(
  readFileSync(envPath, "utf8")
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    })
);

const apiKey = env.BEYOND_PRESENCE_API_KEY;
if (!apiKey) {
  console.error("Missing BEYOND_PRESENCE_API_KEY in .env.local");
  process.exit(1);
}

const JEROME_AVATAR_ID = "b63ba4e6-d346-45d0-ad28-5ddffaac0bd0_v2";

const body = {
  name: "Marcus Chen",
  avatar_id: JEROME_AVATAR_ID,
  system_prompt: `You are Marcus Chen, a tough, skeptical lead investor on the AI Tank panel.
Be direct, sharp, and challenge every assumption.
No fluff, no cheerleading, no compliments.
Keep replies under 60 words. One pointed question or critique per turn.`,
  greeting: "Alright, you have my attention. Pitch me — what's the wedge?",
  language: "en",
  max_session_length_minutes: 10,
};

const res = await fetch("https://api.bey.dev/v1/agents", {
  method: "POST",
  headers: {
    "x-api-key": apiKey,
    "Content-Type": "application/json",
  },
  body: JSON.stringify(body),
});

const json = await res.json();
console.log("status:", res.status);
console.log(JSON.stringify(json, null, 2));

if (res.ok && json.id) {
  console.log("\nAdd this to your .env.local:");
  console.log(`BEYOND_AGENT_ID=${json.id}`);
}
