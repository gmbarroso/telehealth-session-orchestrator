import { Injectable } from '@nestjs/common';
import { BillingEventType } from '../enums/billing-event-type.enum';
import { BillingEventRepository } from '../repositories/billing-event.repository';
import { LoggingService } from '../../observability/logging.service';
import { MetricsService } from '../../observability/metrics.service';

interface BillingExecutionInput {
  sessionId: string;
  dedupeKey: string;
  attempt: number;
  simulateFailure?: boolean;
  requestId?: string;
  correlationId?: string;
}

interface BillingExecutionResult {
  duplicateRequest: boolean;
  succeeded: boolean;
  errorMessage?: string;
}

@Injectable()
export class BillingOrchestratorService {
  constructor(
    private readonly billingEventRepository: BillingEventRepository,
    private readonly logger: LoggingService,
    private readonly metrics: MetricsService,
  ) {}

  async execute(input: BillingExecutionInput): Promise<BillingExecutionResult> {
    const requested = await this.billingEventRepository.createIfNotExists({
      sessionId: input.sessionId,
      dedupeKey: input.dedupeKey,
      type: BillingEventType.REQUESTED,
      result: 'PENDING',
      attempt: input.attempt,
      requestId: input.requestId,
      correlationId: input.correlationId,
    });

    if (!requested.created) {
      this.metrics.increment('billing.request.duplicate');
      this.logger.info('Duplicate billing request', {
        sessionId: input.sessionId,
        dedupeKey: input.dedupeKey,
      });
      return { duplicateRequest: true, succeeded: true };
    }

    this.metrics.increment('billing.request.accepted');
    this.logger.info('Billing request accepted', {
      sessionId: input.sessionId,
      dedupeKey: input.dedupeKey,
      attempt: input.attempt,
    });

    if (input.simulateFailure) {
      const errorMessage = 'Simulated billing write failure';
      await this.billingEventRepository.create({
        sessionId: input.sessionId,
        dedupeKey: `${input.dedupeKey}:failed:${input.attempt}`,
        type: BillingEventType.FAILED,
        result: 'FAILED',
        attempt: input.attempt,
        errorMessage,
        requestId: input.requestId,
        correlationId: input.correlationId,
      });

      this.metrics.increment('billing.request.failed');
      this.logger.warn('Billing request failed', {
        sessionId: input.sessionId,
        dedupeKey: input.dedupeKey,
        attempt: input.attempt,
        errorMessage,
      });

      return {
        duplicateRequest: false,
        succeeded: false,
        errorMessage,
      };
    }

    await this.billingEventRepository.create({
      sessionId: input.sessionId,
      dedupeKey: `${input.dedupeKey}:succeeded:${input.attempt}`,
      type: BillingEventType.SUCCEEDED,
      result: 'SUCCEEDED',
      attempt: input.attempt,
      requestId: input.requestId,
      correlationId: input.correlationId,
    });

    this.metrics.increment('billing.request.succeeded');
    this.logger.info('Billing request succeeded', {
      sessionId: input.sessionId,
      dedupeKey: input.dedupeKey,
      attempt: input.attempt,
    });

    return {
      duplicateRequest: false,
      succeeded: true,
    };
  }
}
