import { IsOptional, IsString, MinLength } from 'class-validator';

export class AskVeritasDto {
  @IsOptional()
  @IsString()
  @MinLength(3)
  question?: string; // se vazio, usa uma pergunta padrao de resumo + inconsistencia
}
