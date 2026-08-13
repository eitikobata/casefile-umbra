import { IsString, MinLength } from 'class-validator';

export class CreateCaseDto {
  @IsString()
  @MinLength(3)
  title: string;

  @IsString()
  sector: string;

  @IsString()
  crimeType: string;
}
