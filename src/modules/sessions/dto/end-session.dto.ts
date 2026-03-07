import { IsEnum, IsOptional, IsString } from 'class-validator';
import { SessionEndedReason } from '../enums/session-ended-reason.enum';

export class EndSessionDto {
  @IsOptional()
  @IsEnum(SessionEndedReason)
  endedReason?: SessionEndedReason;

  @IsOptional()
  @IsString()
  finalizationSource?: string;
}
