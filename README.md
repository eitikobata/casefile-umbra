# CASEFILE: UMBRA

**An investigative case file system built around retrieval-augmented generation** — witnesses give
testimony (text, AI-narrated audio, or forensic photo reports), everything gets embedded into a
vector store, and an AI partner cross-references the evidence to summarize the case and catch
contradictions between witnesses, live. Then you have to prove you caught it too — accuse the
witness you think is lying, and the department checks your work.

It's a Blade Runner-flavored take on a very real engineering problem: how do you make an LLM
reason over a growing pile of case-specific evidence without either drowning its context window or
answering from memory instead of from the actual file? The answer here is the same one production
RAG systems use — embed, index, retrieve, then generate only from what retrieval returns.

**Live demo:** [umbra.eitikobata.com](https://umbra.eitikobata.com) — hit **Generate case** and the whole pipeline runs in front of you.

![A generated case: two written testimonies and an audio log, all indexed](docs/case.jpg)

---

## What it does

1. A case gets created — either generated synthetically (template skeleton + Gemini-written
   testimony, with one witness given a deliberately planted contradiction) or entered manually.
2. Each piece of evidence — a written statement, a witness audio log, a scene photo — gets turned
   into an embedding and written to Postgres via `pgvector`.
3. Ask the case's AI analyst a question — "summarize this" or "find the inconsistency" — and it
   runs a real semantic search over that case's evidence, pulls back the top matches, and answers
   using only what the search returned. Not the whole case file. Not memory. Just retrieval.
4. **Solve it.** Accuse the witness you believe is lying. Two attempts — a wrong first guess gets a
   warning and a second chance; a wrong second guess closes the case as failed, with the department
   revealing who it actually was. Get it right, and the case closes solved. This is what turns the
   whole thing from a demo you watch into an investigation you actually have to win.
5. Every pipeline step (audio synthesis, transcription, indexing, analysis, resolution) runs as a
   background job or a synchronous check, and pushes live status to the browser over WebSocket, so
   you watch the case assemble itself instead of staring at a spinner.
6. The same archive is also queryable by any MCP client, over a small read-only tool server — see
   [MCP Server](#mcp-server) below.

## A case, end to end

![The case index](docs/index.jpg)

The scene photo goes through RETINA, which writes the forensic report that gets indexed as evidence:

![RETINA forensic scan of the scene photo](docs/retina.jpg)

VERITAS answers only from what retrieval returns, cites the evidence by number and flags where witnesses disagree:

![VERITAS analysis: case summary, testimony table and the crate-colour inconsistency](docs/veritas.jpg)

Once you think you caught the contradiction, you accuse a witness and the department checks your work:

![Verdict after accusing the witness whose account didn't hold](docs/verdict.jpg)

---

## The lore, and what it's actually doing

Every system in the UI has an in-universe name. None of it is decorative — each one maps to a real
piece of the pipeline:

| In the interface | What it actually is |
|---|---|
| **ECHO** | Text-to-speech (Gemini TTS, one of 30 voices picked to match each witness) generates spoken testimony, then Gemini's audio-understanding transcribes it back — a full synthesize → persist → transcribe round trip, on demand, per piece of evidence |
| **Memory Archive** | The embedding + `pgvector` semantic search layer |
| **VERITAS** | The RAG query itself: embed the question, retrieve top-k evidence, generate an answer grounded only in what came back |
| **RETINA** | The forensic-photo evidence viewer — a real photo cycles through a blurred, rapid-fire scan (frame timing pulled from the actual peaks in the sound effect, not a guessed interval) before settling on a random final frame and revealing the report |
| **MC8PD** | The department itself — the resolution game's accusation flow and its verdicts, written by hand rather than generated, because the moment you find out if you were right isn't the place to gamble on an API being up |

## Solving a case

Every synthetic case ships with an answer key the player never sees: one witness's account was
deliberately written to contradict the others. VERITAS can help you find it — or you can read the
testimonies yourself. Either way, you accuse a witness, and the accusation triggers a real staged
sequence (transmitting → interrogating → verdict) with its own sound design and a loading bar, not
just a modal that pops open. Two wrong guesses and the department reassigns your case, tells you
the investigation costs aren't coming back, and shows you who it actually was.

## Sound, done properly

Every interactive sound effect in the UI — from the RETINA scanner's clacks to the targeting
reticle sweeping across the screen to lock onto a case, to the department's transmission tones
during an accusation — is synced to the *actual* audio, not a hand-tuned guess. A small Web Audio
API utility (`frontend/lib/audioSync.ts`) analyzes each clip's real energy peaks the moment it
loads and fires the visual beat exactly when the sound does. Swap in a different sound effect later
and the sync recalculates itself; nothing needs to be re-timed by hand.

## MCP Server

The archive is also exposed as an [MCP](https://modelcontextprotocol.io) server at `/mcp`, so any
MCP client — Claude, an agent, another tool — can query it directly instead of going through the
UI. Three tools, all read-only:

| Tool | What it does |
|---|---|
| `search_case_evidence` | Runs the same VERITAS RAG query the UI uses — grounded only in that case's indexed evidence, not general knowledge |
| `get_case_summary` | Fetches a case's title, sector, crime type, status, and summary |
| `list_cases` | Lists recent cases, skipping ones still generating or that failed to |

Deliberately **not** exposed: case creation. Generating a new case runs the full pipeline —
testimony, TTS, embeddings, across up to three AI providers — and letting a public MCP client
trigger that on every call would defeat the whole point of the free-tier budget work described
below. These three tools only ever query cases that already exist, and `get_case_summary` /
`list_cases` explicitly select safe fields — never the resolution answer key, which would let a
client "solve" any case by just reading it back.

The endpoint sits behind a shared bearer token (`MCP_ACCESS_TOKEN`, fails closed if unset) and a
daily call cap backed by Redis (`MCP_DAILY_CALL_LIMIT`) — `search_case_evidence` burns a real AI
provider call each time, so this is the outer guard rail protecting the same free-tier budget
`ai-router` manages internally.

## Multi-provider AI, with fallback

Text generation, transcription, and RAG synthesis don't run on Gemini alone — they try Groq first,
fall back to OpenRouter, and fall back to Gemini last, with a small in-memory circuit breaker that
skips a provider for a minute after it 429s instead of hammering it on every call. TTS and
embeddings stay Gemini-only — Groq and OpenRouter don't offer either on their free tiers, confirmed
live against their APIs rather than assumed from docs. The routing isn't arbitrary: Gemini's own
free-tier budget is reserved for the two tasks that have no alternative, and the higher-volume
providers absorb everything that can be done elsewhere.

## Architecture

```mermaid
flowchart LR
  UI["Next.js<br/>(App Router)"] -->|HTTP: enqueue and return| API
  subgraph Backend["NestJS backend"]
    API["REST API"]
    subgraph Queues["BullMQ queues, one worker each"]
      GEN["Case generation"]
      ECHO["ECHO<br/>witness audio (TTS)"]
      IDX["Indexing<br/>embeddings"]
      VER["VERITAS<br/>contradiction analysis"]
      CLEAN["Cleanup sweep<br/>(daily)"]
    end
    ROUTER["AI router<br/>budget + fallback"]
    MCP["/mcp<br/>read-only tools"]
    WS["Socket.IO gateway"]
  end
  API --> GEN --> ECHO --> IDX --> VER
  GEN & ECHO & VER --> ROUTER
  ROUTER --> GROQ[Groq] & OR[OpenRouter] & GEM[Gemini]
  IDX --> PG[("Postgres + pgvector")]
  GEN & VER --> PG
  ECHO --> VOL[("Audio volume<br/>(persistent)")]
  CLEAN --> PG & VOL
  Queues -.->|stage status| WS -->|live pipeline status| UI
  EXT["External MCP clients"] -->|shared token, daily cap| MCP --> PG
  Backend --- REDIS[("Redis<br/>queues + MCP rate limit")]
```

Each pipeline stage — case generation, ECHO (audio), indexing, VERITAS (analysis), and a scheduled
cleanup sweep — is its own BullMQ queue with its own worker. Nothing runs inline inside an HTTP
request; the API just enqueues and returns, and the frontend finds out what happened via WebSocket.
Case resolution is the one deliberate exception — accusing a witness is a synchronous check against
data the server already has, so it answers immediately rather than round-tripping through a queue.

### Decisions worth knowing about

- **pgvector over a dedicated vector DB.** At this project's scale, a separate vector database adds
  an operational dependency for a performance ceiling this app will never hit. `pgvector` keeps the
  relational data and the embeddings in the same transaction, in infrastructure already running —
  the real trade-off is a less mature ANN index (`ivfflat`) than a dedicated vector DB ships with,
  which is fine at this scale and would need revisiting at a much larger one.
- **Gemini overload gets its own error path.** A 429 or 503 from Gemini isn't the same failure as a
  bug in this app, and the UI says so explicitly instead of showing a generic error — the free tier
  gets rate-limited under real use, and that's not something a "something went wrong" message
  should imply is broken.
- **The resolution verdicts are hand-written, not generated.** Every other piece of narrative text
  in this project comes from Gemini. The case-closing verdict doesn't, on purpose — it's the one
  moment where depending on a rate-limited API would undercut the payoff it's delivering.
- **Every generated case has an answer key.** Synthetic cases are generated with a deliberately
  planted contradiction between two witnesses, tracked internally but never exposed to the UI until
  the case resolves. It's what makes it possible to verify VERITAS — and the player — are actually
  catching a real contradiction, not just producing something plausible-sounding.
- **Persistent audio, on a persistent volume.** Generated witness audio is saved to disk (not just
  transcribed and discarded) because container filesystems are ephemeral — this only works because
  it's mounted as a real Docker volume, not written into the container's own layer.
- **A self-clean sweep, on a schedule.** Synthetic demo cases don't live forever; a daily BullMQ job
  purges anything past a configurable age, audio files included, so a public demo link can't be
  used to quietly fill the disk.
- **A failed case generation is persisted, not just broadcast.** The first version of this only
  emitted a WebSocket event on failure — reload the page after the fact and a case that died
  mid-generation looked identical to one still generating, forever, with no error and no way to
  retry. A dedicated `GENERATION_FAILED` status fixes that: it's read on page load, not just caught
  live.
- **The MCP server is read-only for the same reason the AI router has a budget.** See
  [MCP Server](#mcp-server) above — every design choice there (no case creation, safe field
  selection, shared token, daily cap) exists to stop a public endpoint from becoming an unmetered
  backdoor into a metered resource.
- **The test suite is mutation-tested, not just coverage-tested.** Line coverage confirms code ran;
  it doesn't confirm anything was actually checked. `ai-router` (the multi-provider fallback logic)
  sits at 100% mutation score under [Stryker](https://stryker-mutator.io) — every artificial bug
  Stryker introduces into that module gets caught by a failing test, not just executed by a passing
  one. Coverage is expanding module by module rather than claimed for the whole codebase at once.

## Stack

**Backend:** NestJS · Prisma · PostgreSQL + pgvector · BullMQ + Redis · Socket.IO · Gemini API · Groq · OpenRouter · MCP (`@rekog/mcp-nest`) · Jest + Stryker (mutation testing)
**Frontend:** Next.js (App Router) · TypeScript · CSS Modules · Web Audio API · Socket.IO client
**Infra:** Docker (separate images per service) · EasyPanel

## Setup

### Backend

```bash
cd backend
npm install
cp .env.example .env   # fill in GEMINI_API_KEY at minimum
npx prisma generate
npx prisma migrate dev
npm run start:dev
```

After the first migration, the vector similarity index has to be created by hand — Prisma has no
concept of `ivfflat` indexes, so this doesn't happen automatically:

```sql
CREATE EXTENSION IF NOT EXISTS vector;

CREATE INDEX IF NOT EXISTS evidence_embedding_idx
ON "Evidence"
USING ivfflat (embedding vector_cosine_ops)
WITH (lists = 100);
```

Key env vars (see `.env.example` for the full list): `DATABASE_URL`, `REDIS_HOST`/`REDIS_PORT`,
`GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `GEMINI_TEXT_MODEL`, `GEMINI_TTS_MODEL`,
`AUDIO_STORAGE_DIR`, `CLEANUP_MAX_AGE_HOURS`, `ADMIN_CLEANUP_TOKEN`, `MCP_ACCESS_TOKEN`,
`MCP_DAILY_CALL_LIMIT`.

Audio storage needs a real persistent volume in production — a plain container filesystem gets
wiped on every redeploy. `AUDIO_STORAGE_DIR` should point at a mounted volume, not a path inside
the container's own writable layer.

### Testing

```bash
npm test                 # unit tests
npm run test:cov         # with coverage
npm run test:mutation    # Stryker - see stryker.conf.json for which modules are in scope
```

### Frontend

```bash
cd frontend
npm install
cp .env.example .env   # NEXT_PUBLIC_API_URL / NEXT_PUBLIC_SOCKET_URL pointing at the backend
npm run dev
```

Both services ship with their own `Dockerfile` for independent deployment.

---

*Part of a themed portfolio series exploring backend architecture through fictional systems —
petition workflows, dispatch consoles, threat correlation, and here, an evidence file that reasons
about itself and makes you prove you can too.*