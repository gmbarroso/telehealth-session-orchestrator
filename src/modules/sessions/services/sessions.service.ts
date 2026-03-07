import { ConflictException, Injectable } from '@nestjs/common';
import { CreateSessionDto } from '../dto/create-session.dto';
import { EndSessionDto } from '../dto/end-session.dto';
import { GenerateBillingDto } from '../dto/generate-billing.dto';
import { SessionCommand } from '../enums/session-command.enum';
import { SessionEndedReason } from '../enums/session-ended-reason.enum';
import { SessionFailureReason } from '../enums/session-failure-reason.enum';
import { SessionStatus } from '../enums/session-status.enum';
import { SessionState } from '../interfaces/session-state.interface';
import { BillingEventRepository } from '../repositories/billing-event.repository';
import { SessionEventRepository } from '../repositories/session-event.repository';
import { SessionRepository } from '../repositories/session.repository';
import { SessionDocument } from '../schemas/session.schema';
import { BillingOrchestratorService } from './billing-orchestrator.service';
import { ReconnectPolicyService } from './reconnect-policy.service';
import { SessionStateMachineService } from './session-state-machine.service';
import { LoggingService } from '../../observability/logging.service';
import { MetricsService } from '../../observability/metrics.service';
import { RequestContextService } from '../../observability/request-context.service';

@Injectable()
export class SessionsService {
  private readonly maxTransitionRetries = 2;

  constructor(
    private readonly sessionRepository: SessionRepository,
    private readonly sessionEventRepository: SessionEventRepository,
    private readonly billingEventRepository: BillingEventRepository,
    private readonly stateMachine: SessionStateMachineService,
    private readonly reconnectPolicy: ReconnectPolicyService,
    private readonly billingOrchestrator: BillingOrchestratorService,
    private readonly logger: LoggingService,
    private readonly metrics: MetricsService,
    private readonly requestContextService: RequestContextService,
  ) {}

  async createSession(dto: CreateSessionDto): Promise<SessionDocument> {
    const session = await this.sessionRepository.create({
      patientId: dto.patientId,
      providerId: dto.providerId,
      status: SessionStatus.CREATED,
      billableDurationSeconds: 0,
      billingAttemptCount: 0,
      activeIntervals: [],
    });

    await this.applyCommand(session.id, SessionCommand.MARK_WAITING, {
      source: dto.createdBy ?? 'api',
    });

    return this.sessionRepository.findByIdOrThrow(session.id);
  }

  async connectSession(sessionId: string, source = 'api'): Promise<SessionDocument> {
    const current = await this.sessionRepository.findByIdOrThrow(sessionId);

    if (current.status === SessionStatus.RECONNECTING) {
      return this.applyCommand(sessionId, SessionCommand.PARTICIPANT_RECONNECT, { source });
    }

    if (current.status === SessionStatus.ACTIVE) {
      return current;
    }

    if ([SessionStatus.CREATED, SessionStatus.WAITING_FOR_PARTICIPANTS].includes(current.status)) {
      await this.applyCommand(sessionId, SessionCommand.CONNECT_PARTICIPANT, { source });
      return this.applyCommand(sessionId, SessionCommand.MARK_ACTIVE, { source });
    }

    if (current.status === SessionStatus.CONNECTING) {
      return this.applyCommand(sessionId, SessionCommand.MARK_ACTIVE, { source });
    }

    throw new ConflictException(`Cannot connect session from ${current.status}`);
  }

  async disconnectSession(sessionId: string, reason = 'participant-disconnect'): Promise<SessionDocument> {
    await this.expireReconnectIfNeeded(sessionId);
    return this.applyCommand(sessionId, SessionCommand.PARTICIPANT_DISCONNECT, {
      reason,
    });
  }

  async heartbeatSession(sessionId: string, source = 'api'): Promise<SessionDocument> {
    await this.expireReconnectIfNeeded(sessionId);
    return this.applyCommand(sessionId, SessionCommand.HEARTBEAT_RECEIVED, {
      source,
    });
  }

  async endSession(sessionId: string, dto: EndSessionDto): Promise<SessionDocument> {
    await this.expireReconnectIfNeeded(sessionId);
    return this.applyCommand(sessionId, SessionCommand.END_SESSION, {
      endedReason: dto.endedReason ?? SessionEndedReason.COMPLETED,
      finalizationSource: dto.finalizationSource ?? 'api',
    });
  }

  async generateBilling(sessionId: string, dto: GenerateBillingDto): Promise<SessionDocument> {
    const requestContext = this.requestContextService.get();

    const pendingSession = await this.applyCommand(sessionId, SessionCommand.REQUEST_BILLING, {
      idempotencyKey: dto.idempotencyKey,
    });

    const dedupeKey = dto.idempotencyKey ?? `billing:${pendingSession.id}`;
    const billingExecution = await this.billingOrchestrator.execute({
      sessionId: pendingSession.id,
      dedupeKey,
      attempt: pendingSession.billingAttemptCount,
      simulateFailure: dto.simulateFailure,
      requestId: requestContext?.requestId,
      correlationId: requestContext?.correlationId,
    });

    if (billingExecution.duplicateRequest) {
      return this.sessionRepository.findByIdOrThrow(sessionId);
    }

    if (billingExecution.succeeded) {
      return this.applyCommand(sessionId, SessionCommand.BILLING_SUCCEEDED, {
        dedupeKey,
      });
    }

    return this.applyCommand(sessionId, SessionCommand.BILLING_FAILED, {
      dedupeKey,
      errorMessage: billingExecution.errorMessage,
      failureReason: SessionFailureReason.BILLING_WRITE_FAILED,
    });
  }

  async getSession(sessionId: string): Promise<SessionDocument> {
    return this.sessionRepository.findByIdOrThrow(sessionId);
  }

  private async expireReconnectIfNeeded(sessionId: string): Promise<void> {
    const session = await this.sessionRepository.findByIdOrThrow(sessionId);
    const now = new Date();

    if (
      session.status === SessionStatus.RECONNECTING &&
      this.reconnectPolicy.isReconnectExpired(now, session.reconnectDeadline)
    ) {
      await this.applyCommand(sessionId, SessionCommand.EXPIRE_RECONNECT, {
        endedReason: SessionEndedReason.RECONNECT_TIMEOUT,
      });
    }
  }

  private async applyCommand(
    sessionId: string,
    command: SessionCommand,
    metadata: Record<string, unknown> = {},
  ): Promise<SessionDocument> {
    const startedAtMs = Date.now();
    const requestContext = this.requestContextService.get();

    for (let attempt = 0; attempt <= this.maxTransitionRetries; attempt += 1) {
      const session = await this.sessionRepository.findByIdOrThrow(sessionId);
      const sessionState = this.toSessionState(session);
      const result = this.stateMachine.transition(sessionState, command, {
        now: new Date(),
        metadata,
      });

      try {
        const updated = await this.sessionRepository.patchWithOptimisticLock(session, result.patch);
        await this.sessionEventRepository.create({
          sessionId: updated.id,
          type: result.eventType,
          command: result.command,
          fromStatus: result.fromStatus,
          toStatus: result.toStatus,
          metadata: result.metadata,
          requestId: requestContext?.requestId,
          correlationId: requestContext?.correlationId,
        });

        this.metrics.increment('sessions.transition.total');
        this.metrics.timing('sessions.transition.duration', Date.now() - startedAtMs);
        this.logger.info('Session transition applied', {
          sessionId: updated.id,
          command,
          fromStatus: result.fromStatus,
          toStatus: result.toStatus,
          idempotent: result.idempotent,
        });

        return updated;
      } catch (error: unknown) {
        if (attempt === this.maxTransitionRetries) {
          this.logger.error('Session transition failed after retries', {
            sessionId,
            command,
            maxRetries: this.maxTransitionRetries,
          });
          throw error;
        }

        this.metrics.increment('sessions.transition.retry');
      }
    }

    throw new ConflictException('Transition retry loop exhausted');
  }

  private toSessionState(session: SessionDocument): SessionState {
    return {
      id: session.id,
      status: session.status,
      startedAt: session.startedAt,
      endedAt: session.endedAt,
      endedReason: session.endedReason,
      failureReason: session.failureReason,
      disconnectedAt: session.disconnectedAt,
      reconnectDeadline: session.reconnectDeadline,
      lastHeartbeatAt: session.lastHeartbeatAt,
      activeIntervals: (session.activeIntervals ?? []).map((interval) => ({
        startAt: interval.startAt,
        endAt: interval.endAt,
      })),
      billableDurationSeconds: session.billableDurationSeconds,
      billingAttemptCount: session.billingAttemptCount,
      finalizationSource: session.finalizationSource,
      lastBillingError: session.lastBillingError,
    };
  }
}
