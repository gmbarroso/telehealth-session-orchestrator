import { SessionEndedReason } from '../enums/session-ended-reason.enum';
import { SessionFailureReason } from '../enums/session-failure-reason.enum';
import { SessionStatus } from '../enums/session-status.enum';

export interface ActiveInterval {
  startAt: Date;
  endAt?: Date;
}

export interface SessionState {
  id: string;
  status: SessionStatus;
  startedAt?: Date;
  endedAt?: Date;
  endedReason?: SessionEndedReason;
  failureReason?: SessionFailureReason;
  disconnectedAt?: Date;
  reconnectDeadline?: Date;
  lastHeartbeatAt?: Date;
  activeIntervals: ActiveInterval[];
  billableDurationSeconds: number;
  billingAttemptCount: number;
  finalizationSource?: string;
  lastBillingError?: string;
}
