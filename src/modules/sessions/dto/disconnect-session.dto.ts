import { IsOptional, IsString } from 'class-validator';

export class DisconnectSessionDto {
  @IsOptional()
  @IsString()
  reason?: string;
}
