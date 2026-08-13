import { IsEnum, IsOptional, IsString, MinLength } from 'class-validator';
import { EvidenceKind } from '@prisma/client';

export class CreateEvidenceDto {
  @IsEnum(EvidenceKind)
  kind: EvidenceKind;

  @IsOptional()
  @IsString()
  sourceName?: string;

  @IsOptional()
  @IsString()
  sourceRole?: string;

  // Para TEXT: o texto direto.
  // Para AUDIO: o texto que sera falado pelo ECHO quando processado.
  // Para IMAGE: uma descricao/contexto pra gerar o laudo.
  @IsString()
  @MinLength(3)
  content: string;
}
