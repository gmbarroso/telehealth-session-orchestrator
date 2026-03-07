import { Global, Module } from '@nestjs/common';
import { LoggingService } from './logging.service';
import { MetricsService } from './metrics.service';
import { RequestContextService } from './request-context.service';

@Global()
@Module({
  providers: [RequestContextService, LoggingService, MetricsService],
  exports: [RequestContextService, LoggingService, MetricsService],
})
export class ObservabilityModule {}
