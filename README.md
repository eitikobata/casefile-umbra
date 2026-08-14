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

## Architecture

```
                     ┌─────────────┐
   Next.js  ───────▶ │   NestJS    │ ───▶ Postgres + pgvector
  (App Router)       │   backend   │ ───▶ Redis (BullMQ queues)
                     └─────────────┘ ───▶ Gemini API (text, embeddings, TTS, audio understanding)
                            │
                            └──▶ Socket.IO ──▶ live pipeline status back to the browser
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

## Stack

**Backend:** NestJS · Prisma · PostgreSQL + pgvector · BullMQ + Redis · Socket.IO · Gemini API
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
`GEMINI_API_KEY`, `GEMINI_TEXT_MODEL`, `GEMINI_TTS_MODEL`, `AUDIO_STORAGE_DIR`,
`CLEANUP_MAX_AGE_HOURS`, `ADMIN_CLEANUP_TOKEN`.

Audio storage needs a real persistent volume in production — a plain container filesystem gets
wiped on every redeploy. `AUDIO_STORAGE_DIR` should point at a mounted volume, not a path inside
the container's own writable layer.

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