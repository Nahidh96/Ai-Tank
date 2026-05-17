# AI Tank

Local test harness for the AI Tank hackathon app — pitch to Marcus and the investor panel with optional Groq, ElevenLabs, and Beyond Presence integrations.

## Install

```bash
npm install
```

## Environment

Copy the example file and add your keys (all optional):

```bash
cp .env.example .env.local
```

```env
GROQ_API_KEY=
ELEVENLABS_API_KEY=
BEYOND_PRESENCE_API_KEY=

# Optional: embed a Bey agent iframe when the key is valid
# BEYOND_AGENT_ID=
```

## Run

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Test in mock mode

1. Rename or clear `.env.local` keys (or leave them empty).
2. Start the dev server.
3. Homepage badges show **Groq / Voice / Avatar: mock**.
4. Send a chat message — Marcus replies with canned tough-investor lines.
5. Visit **Scorecard**, paste text, click **Analyze** — mock scores appear.
6. Avatar shows the static **MC** card with a glow when “speaking” (no audio).

## Test in live mode

1. Set keys in `.env.local` and restart `npm run dev`.
2. **Groq**: chat and scorecard use `llama-3.3-70b-versatile`; failures fall back to mock.
3. **ElevenLabs (per-investor voices)**: each reply is sent to `/api/voice` with its `investorId`. The route maps each investor to a different ElevenLabs preset voice (Adam for Marcus, Bella for Priya, Antoni for James, Rachel for Elena, Josh for David). Audio is decoded to a Blob URL, gated by `canplaythrough` for smooth playback, and each turn's replies are played **sequentially** so they don't overlap. A Web Audio AnalyserNode samples amplitude in real time so the active investor's avatar pulses and the mouth moves in sync.
4. **Beyond Presence (5 agents, auto-created)**: `/api/avatar` verifies the key, lists existing agents, then **creates any missing investor agent** by name. Each investor uses a Bey public default avatar:
   - Marcus → Jerome, Priya → Laura, James → Yuruo, Elena → Nelly, David → Jerome (shared face)
   - Agent ids are cached in memory and can be pinned with `BEYOND_AGENT_ID` (Marcus) or `BEYOND_AGENT_ID_<INVESTOR>` (e.g. `BEYOND_AGENT_ID_PRIYA=...`) in `.env.local`.
   - **Text + Voice** mode: stylized colored avatar of whoever is speaking, lip-syncs to that investor's ElevenLabs voice.
   - **Live Video Call** mode: pick an investor from the 5 small buttons, the iframe loads `https://bey.chat/{agentId}` for them. You talk to that one investor live with mic and lip-synced video.

### Re-create Bey agents

If you delete agents in the [Bey dashboard](https://app.bey.chat/myAgents), the next `/api/avatar` call auto-creates the missing ones. To force re-create from the CLI:

```bash
# creates Marcus only — left around for reference
node scripts/create-bey-agent.mjs
```

You don't need to do anything in the Bey dashboard for the 5-investor setup — `/api/avatar` handles it. Only touch the dashboard if you want to record **custom** avatars (e.g. give every investor a unique face — Bey only ships 4 default public avatars, so Marcus + David share Jerome by default).

### Why isn't the iframe lip-synced to MY ElevenLabs voice?

Beyond Presence's bey.chat iframe runs its **own** pipeline (STT + LLM + TTS + video). It can only lip-sync to audio it generates internally. True ElevenLabs-driven lip sync requires the LiveKit speech-to-video session, which is a separate Python/Node worker that pipes audio frames into Beyond Presence over LiveKit — out of scope for a Next.js-only hackathon app.

This app gives you the best of both worlds:
- **Text mode** — your ElevenLabs voice with amplitude-reactive mouth animation on the stylized avatar (looks alive without a video backend).
- **Live call mode** — perfect lip sync via Beyond Presence's hosted pipeline.

## The Panel & Phases

There are 5 investors with distinct personas, domains, and colors:

| Investor | Domain | Trigger keywords |
|----------|--------|------------------|
| **Marcus** (lead) | B2B SaaS, unit economics | always responds |
| **Priya** | Consumer, growth loops, retention | consumer, users, growth, viral, retention, social… |
| **James** | Fintech, compliance | fintech, payment, compliance, kyc, aml, license, fraud… |
| **Elena** | Deep tech, IP moats | ai, ml, model, patent, ip, moat, algorithm, data, deep… |
| **David** | Marketplaces, GTM | marketplace, gtm, sales, channel, distribution, partner… |

Specialist selection uses **word-boundary regex** matching against your message so noise like "stripe" doesn't trigger Elena via "ip".

### Phase logic (driven by `/api/chat` from user-turn count)

| Phase | Turn | Behavior |
|-------|------|----------|
| **Pitch** | 1 | Only Marcus replies — sets the table. |
| **Grilling** | 2–5 | Marcus + 1 specialist (best keyword match, otherwise rotate). |
| **Verdict** | manual / 6+ | Click **Demand verdict** — all 5 return IN/OUT + one-line reasoning, rendered as badges on each investor card with an aggregate IN/OUT banner. |

Investor cards glow with their color when their reply is on screen. Only Marcus's reply plays via ElevenLabs (he's the avatar anchor) — others are text-only to avoid audio overlap.

## API routes

| Route | Method | Purpose |
|-------|--------|---------|
| `/api/chat` | POST | `{ message, history }` → `{ replies: [{ investorId, content }], phase }` |
| `/api/verdict` | POST | `{ history }` → `{ verdicts: [{ investorId, decision, reasoning }] }` |
| `/api/scorecard` | POST | `{ transcript }` → four scores + summary |
| `/api/voice` | POST | `{ text }` → base64 MP3 or text-only fallback |
| `/api/avatar` | GET | Beyond Presence status / agent id |
| `/api/status` | GET | Which services have keys configured |

## Build

```bash
npm run build
npm start
```
