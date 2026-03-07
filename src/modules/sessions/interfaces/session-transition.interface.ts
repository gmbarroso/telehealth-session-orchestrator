import { SessionCommand } from '../enums/session-command.enum';
import { SessionEventType } from '../enums/session-event-type.enum';
import { SessionStatus } from '../enums/session-status.enum';
import { SessionState } from './session-state.interface';

export interface SessionTransitionInput {
  now?: Date;
  metadata?: Record<string, unknown>;
}

export interface SessionTransitionResult {
  command: SessionCommand;
  eventType: SessionEventType;
  fromStatus: SessionStatus;
  toStatus: SessionStatus;
  idempotent: boolean;
  patch: Partial<SessionState> & { status: SessionStatus };
  metadata: Record<string, unknown>;
}
