import { Injectable } from '@nestjs/common';
import { SessionCommand } from '../enums/session-command.enum';
import { SessionEndedReason } from '../enums/session-ended-reason.enum';
import { SessionEventType } from '../enums/session-event-type.enum';
import { SessionFailureReason } from '../enums/session-failure-reason.enum';
import { SessionStatus } from '../enums/session-status.enum';
import {
  SessionTransitionInput,
  SessionTransitionResult,
} from '../interfaces/session-transition.interface';
import { SessionState } from '../interfaces/session-state.interface';
import { InvalidSessionTransitionError } from './invalid-transition.error';
import { ReconnectPolicyService } from './reconnect-policy.service';

@Injectable()
export class SessionStateMachineService {
  constructor(private readonly reconnectPolicyService: ReconnectPolicyService) {}

  transition(
    session: SessionState,
    command: SessionCommand,
    input: SessionTransitionInput = {},
  ): SessionTransitionResult {
    const now = input.now ?? new Date();
    const metadata = input.metadata ?? {};

    switch (command) {
      case SessionCommand.MARK_WAITING:
        return this.markWaiting(session, now, metadata);
      case SessionCommand.CONNECT_PARTICIPANT:
        return this.connectParticipant(session, now, metadata);
      case SessionCommand.MARK_ACTIVE:
        return this.markActive(session, now, metadata);
      case SessionCommand.PARTICIPANT_DISCONNECT:
        return this.participantDisconnect(session, now, metadata);
      case SessionCommand.PARTICIPANT_RECONNECT:
        return this.participantReconnect(session, now, metadata);
      case SessionCommand.HEARTBEAT_RECEIVED:
        return this.heartbeatReceived(session, now, metadata);
      case SessionCommand.END_SESSION:
        return this.endSession(session, now, metadata);
      case SessionCommand.REQUEST_BILLING:
        return this.requestBilling(session, now, metadata);
      case SessionCommand.BILLING_SUCCEEDED:
        return this.billingSucceeded(session, now, metadata);
      case SessionCommand.BILLING_FAILED:
        return this.billingFailed(session, now, metadata);
      case SessionCommand.CANCEL_SESSION:
        return this.cancelSession(session, now, metadata);
      case SessionCommand.MARK_FAILURE:
        return this.markFailure(session, now, metadata);
      case SessionCommand.EXPIRE_RECONNECT:
        return this.expireReconnect(session, now, metadata);
      default:
        throw new InvalidSessionTransitionError(command, session.status);
    }
  }

  private markWaiting(
    session: SessionState,
    now: Date,
    metadata: Record<string, unknown>,
  ): SessionTransitionResult {
    if (session.status === SessionStatus.WAITING_FOR_PARTICIPANTS) {
      return this.idempotentResult(session, SessionCommand.MARK_WAITING, metadata, now);
    }

    if (session.status !== SessionStatus.CREATED) {
      throw new InvalidSessionTransitionError(SessionCommand.MARK_WAITING, session.status);
    }

    return this.buildResult(session, SessionCommand.MARK_WAITING, SessionStatus.WAITING_FOR_PARTICIPANTS, {
      ...metadata,
      transitionedAt: now.toISOString(),
    });
  }

  private connectParticipant(
    session: SessionState,
    now: Date,
    metadata: Record<string, unknown>,
  ): SessionTransitionResult {
    if (session.status === SessionStatus.CONNECTING) {
      return this.idempotentResult(session, SessionCommand.CONNECT_PARTICIPANT, metadata, now);
    }

    if (![SessionStatus.CREATED, SessionStatus.WAITING_FOR_PARTICIPANTS].includes(session.status)) {
      throw new InvalidSessionTransitionError(SessionCommand.CONNECT_PARTICIPANT, session.status);
    }

    return this.buildResult(session, SessionCommand.CONNECT_PARTICIPANT, SessionStatus.CONNECTING, {
      ...metadata,
      connectedAt: now.toISOString(),
    });
  }

  private markActive(
    session: SessionState,
    now: Date,
    metadata: Record<string, unknown>,
  ): SessionTransitionResult {
    if (session.status === SessionStatus.ACTIVE) {
      return this.idempotentResult(session, SessionCommand.MARK_ACTIVE, metadata, now);
    }

    if (![SessionStatus.CONNECTING, SessionStatus.WAITING_FOR_PARTICIPANTS].includes(session.status)) {
      throw new InvalidSessionTransitionError(SessionCommand.MARK_ACTIVE, session.status);
    }

    const intervals = this.ensureOpenActiveInterval(session.activeIntervals, now);

    return this.buildResult(session, SessionCommand.MARK_ACTIVE, SessionStatus.ACTIVE, {
      startedAt: session.startedAt ?? now,
      lastHeartbeatAt: now,
      activeIntervals: intervals,
      disconnectedAt: undefined,
      reconnectDeadline: undefined,
      ...metadata,
    });
  }

  private participantDisconnect(
    session: SessionState,
    now: Date,
    metadata: Record<string, unknown>,
  ): SessionTransitionResult {
    if (session.status === SessionStatus.RECONNECTING) {
      return this.idempotentResult(session, SessionCommand.PARTICIPANT_DISCONNECT, metadata, now);
    }

    if (session.status !== SessionStatus.ACTIVE) {
      throw new InvalidSessionTransitionError(SessionCommand.PARTICIPANT_DISCONNECT, session.status);
    }

    const deadline = this.reconnectPolicyService.calculateDeadline(now);
    const closedIntervals = this.closeOpenIntervals(session.activeIntervals, now);

    return this.buildResult(session, SessionCommand.PARTICIPANT_DISCONNECT, SessionStatus.RECONNECTING, {
      disconnectedAt: now,
      reconnectDeadline: deadline,
      activeIntervals: closedIntervals,
      ...metadata,
    });
  }

  private participantReconnect(
    session: SessionState,
    now: Date,
    metadata: Record<string, unknown>,
  ): SessionTransitionResult {
    if (session.status === SessionStatus.ACTIVE) {
      return this.idempotentResult(session, SessionCommand.PARTICIPANT_RECONNECT, metadata, now);
    }

    if (session.status !== SessionStatus.RECONNECTING) {
      throw new InvalidSessionTransitionError(SessionCommand.PARTICIPANT_RECONNECT, session.status);
    }

    if (!this.reconnectPolicyService.isReconnectAllowed(now, session.reconnectDeadline)) {
      throw new InvalidSessionTransitionError(SessionCommand.PARTICIPANT_RECONNECT, session.status, {
        reason: 'RECONNECT_WINDOW_EXPIRED',
        reconnectDeadline: session.reconnectDeadline?.toISOString(),
        now: now.toISOString(),
      });
    }

    const intervals = this.ensureOpenActiveInterval(session.activeIntervals, now);
    return this.buildResult(session, SessionCommand.PARTICIPANT_RECONNECT, SessionStatus.ACTIVE, {
      disconnectedAt: undefined,
      reconnectDeadline: undefined,
      lastHeartbeatAt: now,
      activeIntervals: intervals,
      ...metadata,
    });
  }

  private heartbeatReceived(
    session: SessionState,
    now: Date,
    metadata: Record<string, unknown>,
  ): SessionTransitionResult {
    if (![SessionStatus.ACTIVE, SessionStatus.RECONNECTING].includes(session.status)) {
      throw new InvalidSessionTransitionError(SessionCommand.HEARTBEAT_RECEIVED, session.status);
    }

    return this.buildResult(session, SessionCommand.HEARTBEAT_RECEIVED, session.status, {
      lastHeartbeatAt: now,
      ...metadata,
    });
  }

  private endSession(
    session: SessionState,
    now: Date,
    metadata: Record<string, unknown>,
  ): SessionTransitionResult {
    if (
      [SessionStatus.ENDED, SessionStatus.BILLING_PENDING, SessionStatus.BILLED, SessionStatus.CANCELLED].includes(
        session.status,
      )
    ) {
      return this.idempotentResult(session, SessionCommand.END_SESSION, metadata, now);
    }

    if (
      ![
        SessionStatus.WAITING_FOR_PARTICIPANTS,
        SessionStatus.CONNECTING,
        SessionStatus.ACTIVE,
        SessionStatus.RECONNECTING,
        SessionStatus.FAILED,
      ].includes(session.status)
    ) {
      throw new InvalidSessionTransitionError(SessionCommand.END_SESSION, session.status);
    }

    const endedReason =
      (metadata.endedReason as SessionEndedReason | undefined) ?? SessionEndedReason.COMPLETED;
    const closedIntervals = this.closeOpenIntervals(session.activeIntervals, now);
    const billableDurationSeconds = this.computeBillableDurationSeconds(closedIntervals);

    return this.buildResult(session, SessionCommand.END_SESSION, SessionStatus.ENDED, {
      endedAt: session.endedAt ?? now,
      endedReason,
      finalizationSource: (metadata.finalizationSource as string | undefined) ?? 'api',
      activeIntervals: closedIntervals,
      billableDurationSeconds,
      disconnectedAt: undefined,
      reconnectDeadline: undefined,
      ...metadata,
    });
  }

  private requestBilling(
    session: SessionState,
    now: Date,
    metadata: Record<string, unknown>,
  ): SessionTransitionResult {
    if (session.status === SessionStatus.BILLED) {
      return this.idempotentResult(session, SessionCommand.REQUEST_BILLING, metadata, now);
    }

    if (![SessionStatus.ENDED, SessionStatus.BILLING_PENDING].includes(session.status)) {
      throw new InvalidSessionTransitionError(SessionCommand.REQUEST_BILLING, session.status);
    }

    return this.buildResult(session, SessionCommand.REQUEST_BILLING, SessionStatus.BILLING_PENDING, {
      billingAttemptCount: session.billingAttemptCount + 1,
      ...metadata,
    });
  }

  private billingSucceeded(
    session: SessionState,
    now: Date,
    metadata: Record<string, unknown>,
  ): SessionTransitionResult {
    if (session.status === SessionStatus.BILLED) {
      return this.idempotentResult(session, SessionCommand.BILLING_SUCCEEDED, metadata, now);
    }

    if (session.status !== SessionStatus.BILLING_PENDING) {
      throw new InvalidSessionTransitionError(SessionCommand.BILLING_SUCCEEDED, session.status);
    }

    return this.buildResult(session, SessionCommand.BILLING_SUCCEEDED, SessionStatus.BILLED, {
      lastBillingError: undefined,
      ...metadata,
    });
  }

  private billingFailed(
    session: SessionState,
    now: Date,
    metadata: Record<string, unknown>,
  ): SessionTransitionResult {
    if (session.status === SessionStatus.ENDED) {
      return this.idempotentResult(session, SessionCommand.BILLING_FAILED, metadata, now);
    }

    if (session.status !== SessionStatus.BILLING_PENDING) {
      throw new InvalidSessionTransitionError(SessionCommand.BILLING_FAILED, session.status);
    }

    return this.buildResult(session, SessionCommand.BILLING_FAILED, SessionStatus.ENDED, {
      failureReason: SessionFailureReason.BILLING_WRITE_FAILED,
      lastBillingError: String(metadata.errorMessage ?? 'Billing provider write failed'),
      ...metadata,
    });
  }

  private cancelSession(
    session: SessionState,
    now: Date,
    metadata: Record<string, unknown>,
  ): SessionTransitionResult {
    if (session.status === SessionStatus.CANCELLED) {
      return this.idempotentResult(session, SessionCommand.CANCEL_SESSION, metadata, now);
    }

    if (![SessionStatus.CREATED, SessionStatus.WAITING_FOR_PARTICIPANTS, SessionStatus.CONNECTING].includes(session.status)) {
      throw new InvalidSessionTransitionError(SessionCommand.CANCEL_SESSION, session.status);
    }

    return this.buildResult(session, SessionCommand.CANCEL_SESSION, SessionStatus.CANCELLED, {
      endedAt: now,
      endedReason:
        (metadata.endedReason as SessionEndedReason | undefined) ?? SessionEndedReason.CANCELLED_BY_PROVIDER,
      ...metadata,
    });
  }

  private markFailure(
    session: SessionState,
    now: Date,
    metadata: Record<string, unknown>,
  ): SessionTransitionResult {
    if (session.status === SessionStatus.FAILED) {
      return this.idempotentResult(session, SessionCommand.MARK_FAILURE, metadata, now);
    }

    if ([SessionStatus.ENDED, SessionStatus.BILLED, SessionStatus.CANCELLED].includes(session.status)) {
      throw new InvalidSessionTransitionError(SessionCommand.MARK_FAILURE, session.status);
    }

    return this.buildResult(session, SessionCommand.MARK_FAILURE, SessionStatus.FAILED, {
      failureReason:
        (metadata.failureReason as SessionFailureReason | undefined) ?? SessionFailureReason.UNKNOWN,
      endedAt: now,
      ...metadata,
    });
  }

  private expireReconnect(
    session: SessionState,
    now: Date,
    metadata: Record<string, unknown>,
  ): SessionTransitionResult {
    if (session.status === SessionStatus.ENDED) {
      return this.idempotentResult(session, SessionCommand.EXPIRE_RECONNECT, metadata, now);
    }

    if (session.status !== SessionStatus.RECONNECTING) {
      throw new InvalidSessionTransitionError(SessionCommand.EXPIRE_RECONNECT, session.status);
    }

    if (!this.reconnectPolicyService.isReconnectExpired(now, session.reconnectDeadline)) {
      throw new InvalidSessionTransitionError(SessionCommand.EXPIRE_RECONNECT, session.status, {
        reason: 'RECONNECT_NOT_EXPIRED',
        reconnectDeadline: session.reconnectDeadline?.toISOString(),
        now: now.toISOString(),
      });
    }

    const endedReason = SessionEndedReason.RECONNECT_TIMEOUT;
    return this.buildResult(session, SessionCommand.EXPIRE_RECONNECT, SessionStatus.ENDED, {
      endedAt: now,
      endedReason,
      disconnectedAt: undefined,
      reconnectDeadline: undefined,
      finalizationSource: 'reconnect-timeout',
      ...metadata,
    });
  }

  private idempotentResult(
    session: SessionState,
    command: SessionCommand,
    metadata: Record<string, unknown>,
    now: Date,
  ): SessionTransitionResult {
    return {
      command,
      eventType: SessionEventType.STATE_TRANSITION,
      fromStatus: session.status,
      toStatus: session.status,
      idempotent: true,
      patch: {
        status: session.status,
      },
      metadata: {
        ...metadata,
        idempotent: true,
        evaluatedAt: now.toISOString(),
      },
    };
  }

  private buildResult(
    session: SessionState,
    command: SessionCommand,
    toStatus: SessionStatus,
    patch: Record<string, unknown>,
  ): SessionTransitionResult {
    return {
      command,
      eventType: SessionEventType.STATE_TRANSITION,
      fromStatus: session.status,
      toStatus,
      idempotent: false,
      patch: {
        ...(patch as Partial<SessionState>),
        status: toStatus,
      },
      metadata: patch,
    };
  }

  private ensureOpenActiveInterval(
    intervals: SessionState['activeIntervals'],
    now: Date,
  ): SessionState['activeIntervals'] {
    if (intervals.length === 0) {
      return [{ startAt: now }];
    }

    const last = intervals[intervals.length - 1];
    if (!last.endAt) {
      return intervals;
    }

    return [...intervals, { startAt: now }];
  }

  private closeOpenIntervals(
    intervals: SessionState['activeIntervals'],
    now: Date,
  ): SessionState['activeIntervals'] {
    if (intervals.length === 0) {
      return intervals;
    }

    const next = [...intervals];
    const last = next[next.length - 1];
    if (!last.endAt) {
      last.endAt = now;
    }
    return next;
  }

  private computeBillableDurationSeconds(intervals: SessionState['activeIntervals']): number {
    const totalMs = intervals.reduce((sum, interval) => {
      if (!interval.endAt) {
        return sum;
      }
      const duration = interval.endAt.getTime() - interval.startAt.getTime();
      return duration > 0 ? sum + duration : sum;
    }, 0);

    return Math.floor(totalMs / 1000);
  }
}
