import { IsOptional, IsString } from 'class-validator';

export class HeartbeatSessionDto {
  @IsOptional()
  @IsString()
  source?: string;
}
