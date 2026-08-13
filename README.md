# CASEFILE: UMBRA

**An investigative case file system built around retrieval-augmented generation** — witnesses give
testimony (text, AI-narrated audio, or forensic photo reports), everything gets embedded into a
vector store, and an AI partner cross-references the evidence to summarize the case and catch
contradictions between witnesses, live.

It's a Blade Runner-flavored take on a very real engineering problem: how do you make an LLM
reason over a growing pile of case-specific evidence without either drowning its context window or
answering from memory instead of from the actual file? The answer here is the same one production
RAG systems use — embed, index, retrieve, then generate only from what retrieval returns.

**[Live demo](https://umbra.eitikobata.com)** · [Backend repo](./backend) · [Frontend repo](./frontend)

---

## What it does

1. A case gets created — either generated synthetically (template skeleton + Gemini-written
   testimony, with one witness given a deliberately planted contradiction) or entered manually.
2. Each piece of evidence — a written statement, a witness audio log, a scene photo — gets turned
   into an embedding and written to Postgres via `pgvector`.
3. Ask the case's AI analyst a question — "summarize this" or "find the inconsistency" — and it
   runs a real semantic search over that case's evidence, pulls back the top matches, and answers
   using only what the search returned. Not the whole case file. Not memory. Just retrieval.
4. Every pipeline step (audio synthesis, transcription, indexing, analysis) runs as a background
   job and pushes live status to the browser over WebSocket, so you watch the case assemble itself
   instead of staring at a spinner.

## The lore, and what it's actually doing

Every system in the UI has an in-universe name. None of it is decorative — each one maps to a real
piece of the pipeline:

| In the interface | What it actually is |
|---|---|
| **ECHO** | Text-to-speech (Gemini TTS) generates a witness's spoken testimony, then Gemini's audio-understanding transcribes it back — a full synthesize → persist → transcribe round trip, on demand, per piece of evidence |
| **Memory Archive** | The embedding + `pgvector` semantic search layer |
| **VERITAS** | The RAG query itself: embed the question, retrieve top-k evidence, generate an answer grounded only in what came back |
| **RETINA** | The forensic-photo evidence viewer — no real image is stored (the "photo" is a generated report), so this is an old-projector-style reveal animation instead of a fake zoom-into-nothing |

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

### Decisions worth knowing about

- **pgvector over a dedicated vector DB.** At this project's scale, a separate vector database adds
  an operational dependency for a performance ceiling this app will never hit. `pgvector` keeps the
  relational data and the embeddings in the same transaction, in infrastructure already running.
  The honest trade-off, and why it was made, is in [`backend/README.md`](./backend/README.md).
- **Every generated case has an answer key.** Synthetic cases are generated with a deliberately
  planted contradiction between two witnesses, tracked internally (`hasPlantedInconsistency`) but
  never exposed to the UI. It's what makes it possible to verify VERITAS is actually catching real
  contradictions and not just producing plausible-sounding text.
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

## Running it locally

Backend and frontend are independent services with their own setup — see
[`backend/README.md`](./backend/README.md) and [`frontend/README.md`](./frontend/README.md) for
the full walkthrough (env vars, migrations, the pgvector index that has to be created by hand, and
so on). Short version:

```bash
cd backend && npm install && npx prisma migrate dev && npm run start:dev
cd frontend && npm install && npm run dev
```

---

*Part of a themed portfolio series exploring backend architecture through fictional systems —
petition workflows, dispatch consoles, threat correlation, and here, an evidence file that reasons
about itself.*