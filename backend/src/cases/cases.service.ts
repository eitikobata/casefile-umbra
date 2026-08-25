import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CaseOrigin, CaseStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  resolutionFinalFailureText,
  resolutionFirstStrikeText,
  resolutionVictoryText,
} from './resolution-flavor';

@Injectable()
export class CasesService {
  constructor(private readonly prisma: PrismaService) {}

  list() {
    return this.prisma.case.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async findById(id: string) {
    const found = await this.prisma.case.findUnique({
      where: { id },
      include: { evidences: true },
    });
    if (!found) throw new NotFoundException(`Case ${id} not found`);
    return found;
  }

  createShell(data: { title: string; sector: string; crimeType: string; origin: CaseOrigin }) {
    return this.prisma.case.create({
      data: { ...data, status: CaseStatus.OPEN },
    });
  }

  createManual(data: { title: string; sector: string; crimeType: string }) {
    return this.createShell({ ...data, origin: CaseOrigin.MANUAL });
  }

  updateTitle(id: string, title: string) {
    return this.prisma.case.update({ where: { id }, data: { title } });
  }

  updateSkeleton(id: string, data: { title: string; sector: string; crimeType: string }) {
    return this.prisma.case.update({ where: { id }, data });
  }

  setPlantedInconsistency(id: string, evidenceId: string) {
    return this.prisma.case.update({
      where: { id },
      data: { plantedInconsistencyEvidenceId: evidenceId },
    });
  }

  updateSummary(id: string, summary: string) {
    return this.prisma.case.update({ where: { id }, data: { summary, status: CaseStatus.UNDER_REVIEW } });
  }

  markGenerationFailed(id: string) {
    return this.prisma.case.update({ where: { id }, data: { status: CaseStatus.GENERATION_FAILED } });
  }

  /**
   * Wipes whatever evidence a failed generation attempt managed to create
   * before it died, and puts the case shell back in the exact "just
   * created, waiting on the queue" state - same title placeholder, same
   * empty sector/crimeType - so GenerationProcessor can run against it as
   * if it were brand new. Without this, a retry after a partial failure
   * (e.g. testimonies created, image report generation is what failed)
   * would call generateCaseNarrative again and end up with two sets of
   * witnesses for the same case.
   */
  async resetForRegeneration(id: string) {
    const found = await this.prisma.case.findUnique({ where: { id } });
    if (!found) throw new NotFoundException(`Case ${id} not found`);

    if (found.origin !== CaseOrigin.SIMULATION) {
      throw new BadRequestException('Only simulated cases can be regenerated.');
    }
    if (found.status === CaseStatus.OPEN && found.title === 'Case file in progress...') {
      throw new ConflictException('This case is already generating.');
    }

    await this.prisma.evidence.deleteMany({ where: { caseId: id } });
    return this.prisma.case.update({
      where: { id },
      data: {
        title: 'Case file in progress...',
        sector: '',
        crimeType: '',
        summary: null,
        status: CaseStatus.OPEN,
        plantedInconsistencyEvidenceId: null,
      },
    });
  }

  /**
   * The resolution game: player accuses a specific evidence's source of
   * lying. Two attempts total - correct on either attempt solves the case,
   * a second wrong attempt closes it as FAILED with the truth revealed.
   */
  async accuse(caseId: string, accusedEvidenceId: string) {
    const caseFile = await this.prisma.case.findUnique({
      where: { id: caseId },
      include: { evidences: true },
    });
    if (!caseFile) throw new NotFoundException(`Case ${caseId} not found`);

    if (caseFile.status === CaseStatus.SOLVED || caseFile.status === CaseStatus.FAILED) {
      throw new ConflictException('This case is already resolved.');
    }

    if (!caseFile.plantedInconsistencyEvidenceId) {
      throw new BadRequestException('This case has no resolution to accuse (manual case).');
    }

    const accused = caseFile.evidences.find((e) => e.id === accusedEvidenceId);
    if (!accused) {
      throw new NotFoundException(`Evidence ${accusedEvidenceId} not found in this case.`);
    }

    const correct = accusedEvidenceId === caseFile.plantedInconsistencyEvidenceId;
    const witnessName = accused.sourceName ?? 'the accused witness';

    if (correct) {
      await this.prisma.case.update({
        where: { id: caseId },
        data: { status: CaseStatus.SOLVED, resolvedAt: new Date() },
      });
      return { correct: true, finalAttempt: true, narrative: resolutionVictoryText(witnessName) };
    }

    const attempts = caseFile.accusationAttempts + 1;

    if (attempts >= 2) {
      const correctEvidence = caseFile.evidences.find(
        (e) => e.id === caseFile.plantedInconsistencyEvidenceId,
      );
      const correctWitnessName = correctEvidence?.sourceName ?? 'someone else';

      await this.prisma.case.update({
        where: { id: caseId },
        data: { status: CaseStatus.FAILED, accusationAttempts: attempts, resolvedAt: new Date() },
      });
      return {
        correct: false,
        finalAttempt: true,
        narrative: resolutionFinalFailureText(witnessName, correctWitnessName),
      };
    }

    await this.prisma.case.update({ where: { id: caseId }, data: { accusationAttempts: attempts } });
    return { correct: false, finalAttempt: false, narrative: resolutionFirstStrikeText(witnessName) };
  }
}
