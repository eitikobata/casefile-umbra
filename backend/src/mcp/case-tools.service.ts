import { Injectable, NotFoundException } from '@nestjs/common';
// Deliberately deep-imported from the mcp subpath, not the package root.
// @rekog/mcp-nest's root barrel (`export * from './authz'` in its index)
// unconditionally requires @nestjs/jwt, @nestjs/passport, and likely
// @nestjs/platform-fastify (a v11-only package) just to load - even though
// we only use plain tools/guards and never touch its built-in OAuth
// subsystem. Importing this subpath instead skips that chain entirely.
// The package has no "exports" map, so this deep path is the only way in;
// pin @rekog/mcp-nest's exact version in package.json (already ^1.9.11 -
// tighten to 1.9.11 if this ever breaks on a minor bump) since this relies
// on its internal dist/ layout, not a documented public entry point.
import { Tool, Context } from '@rekog/mcp-nest/dist/mcp';
import { CaseStatus } from '@prisma/client';
import { z } from 'zod';
import { VeritasService } from '../veritas/veritas.service';
import { PrismaService } from '../prisma/prisma.service';

const GENERATING_TITLE_PLACEHOLDER = 'Case file in progress...';

// Deliberately excludes plantedInconsistencyEvidenceId - that field is the
// answer key for the resolution game (which witness's testimony was
// written to contradict the others). Reusing CasesService.findById() here
// would leak it straight to an MCP client, letting anyone "solve" any case
// by just reading the field back. Every query below uses this select
// explicitly instead of `include: { evidences: true }` or `findById()`.
const SAFE_CASE_SELECT = {
  id: true,
  title: true,
  sector: true,
  crimeType: true,
  summary: true,
  status: true,
  origin: true,
  createdAt: true,
} as const;

/**
 * Read-only MCP surface over the archive - deliberately does NOT expose
 * case creation. Generating a new case runs the full async pipeline
 * (testimony + TTS + embeddings across up to 3 AI providers), which is
 * expensive and unbounded; letting a public MCP client trigger that on
 * every call would defeat the whole point of the free-tier budget work in
 * ai-router. These three tools only ever query cases that already exist.
 *
 * Auth (McpAuthGuard) and rate limiting (McpRateLimitGuard) are applied
 * globally to every tool in this server via McpModule.forRoot({ guards })
 * in mcp.module.ts, not per-method here.
 */
@Injectable()
export class CaseToolsService {
  constructor(
    private readonly veritas: VeritasService,
    private readonly prisma: PrismaService,
  ) {}

  @Tool({
    name: 'search_case_evidence',
    description:
      "Ask a question about a case, answered only from that case's indexed evidence via semantic search (RAG) - not from general knowledge or the model's memory. Good for summaries or asking whether the witness testimonies are consistent with each other.",
    parameters: z.object({
      caseId: z.string().describe('The case id to search within'),
      question: z
        .string()
        .optional()
        .describe(
          'The question to ask. If omitted, defaults to a general case summary plus an inconsistency check.',
        ),
    }),
  })
  async searchCaseEvidence(
    { caseId, question }: { caseId: string; question?: string },
    _context: Context,
  ) {
    const result = await this.veritas.ask(caseId, question);
    return result.answer;
  }

  @Tool({
    name: 'get_case_summary',
    description:
      "Fetch a single case's metadata: title, sector, crime type, status, and its summary once resolved. Does not reveal the resolution answer key.",
    parameters: z.object({
      caseId: z.string().describe('The case id to look up'),
    }),
  })
  async getCaseSummary({ caseId }: { caseId: string }, _context: Context) {
    const found = await this.prisma.case.findUnique({
      where: { id: caseId },
      select: SAFE_CASE_SELECT,
    });

    if (!found) {
      throw new NotFoundException(`Case ${caseId} not found`);
    }

    return found;
  }

  @Tool({
    name: 'list_cases',
    description:
      'List cases in the archive, most recently created first. Skips cases still generating and cases whose generation failed.',
    parameters: z.object({
      limit: z.number().int().min(1).max(20).optional().describe('Max cases to return, 1-20. Defaults to 10.'),
    }),
  })
  async listCases({ limit }: { limit?: number }, _context: Context) {
    const cases = await this.prisma.case.findMany({
      where: {
        title: { not: GENERATING_TITLE_PLACEHOLDER },
        status: { not: CaseStatus.GENERATION_FAILED },
      },
      select: SAFE_CASE_SELECT,
      orderBy: { createdAt: 'desc' },
      take: limit ?? 10,
    });

    return cases;
  }
}
