import { Injectable, Logger } from '@nestjs/common';
import { RequestContextService } from './request-context.service';

@Injectable()
export class LoggingService {
  private readonly logger = new Logger('App');

  constructor(private readonly requestContextService: RequestContextService) {}

  info(message: string, metadata: Record<string, unknown> = {}): void {
    this.logger.log(this.buildPayload(message, metadata));
  }

  warn(message: string, metadata: Record<string, unknown> = {}): void {
    this.logger.warn(this.buildPayload(message, metadata));
  }

  error(message: string, metadata: Record<string, unknown> = {}): void {
    this.logger.error(this.buildPayload(message, metadata));
  }

  private buildPayload(message: string, metadata: Record<string, unknown>): string {
    const context = this.requestContextService.get();
    return JSON.stringify({
      timestamp: new Date().toISOString(),
      message,
      requestId: context?.requestId,
      correlationId: context?.correlationId,
      ...metadata,
    });
  }
}
