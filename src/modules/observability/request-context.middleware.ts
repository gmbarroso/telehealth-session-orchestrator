import { Injectable, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { RequestContextService } from './request-context.service';

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  constructor(private readonly requestContextService: RequestContextService) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const headerRequestId = req.header('x-request-id');
    const headerCorrelationId = req.header('x-correlation-id');
    const requestId = headerRequestId || randomUUID();
    const correlationId = headerCorrelationId || requestId;

    res.setHeader('x-request-id', requestId);
    res.setHeader('x-correlation-id', correlationId);

    this.requestContextService.run({ requestId, correlationId }, () => {
      next();
    });
  }
}
