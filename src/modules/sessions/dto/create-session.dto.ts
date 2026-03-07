import { IsOptional, IsString, MinLength } from 'class-validator';

export class CreateSessionDto {
  @IsString()
  @MinLength(2)
  patientId!: string;

  @IsString()
  @MinLength(2)
  providerId!: string;

  @IsOptional()
  @IsString()
  createdBy?: string;
}
