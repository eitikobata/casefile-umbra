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

  // For TEXT: the text itself.
  // For AUDIO: the text that will be spoken by ECHO once processed.
  // For IMAGE: a description/context to generate the report from.
  @IsString()
  @MinLength(3)
  content: string;
}
