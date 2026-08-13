import { Injectable, NotFoundException } from '@nestjs/common';
import { CaseOrigin, CaseStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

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
    if (!found) throw new NotFoundException(`Dossie ${id} nao encontrado`);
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
}
