import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class GenerateBillingDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  idempotencyKey?: string;

  @IsOptional()
  @IsBoolean()
  simulateFailure?: boolean;
}
