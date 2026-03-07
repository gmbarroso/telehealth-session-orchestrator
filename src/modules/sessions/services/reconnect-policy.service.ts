import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class ReconnectPolicyService {
  private readonly gracePeriodSeconds: number;

  constructor(private readonly configService: ConfigService) {
    this.gracePeriodSeconds = Number(
      this.configService.get<number>('session.reconnectGraceSeconds') ?? 30,
    );
  }

  getGracePeriodSeconds(): number {
    return this.gracePeriodSeconds;
  }

  calculateDeadline(disconnectedAt: Date): Date {
    return new Date(disconnectedAt.getTime() + this.gracePeriodSeconds * 1000);
  }

  isReconnectAllowed(now: Date, deadline?: Date): boolean {
    if (!deadline) {
      return false;
    }
    return now.getTime() <= deadline.getTime();
  }

  isReconnectExpired(now: Date, deadline?: Date): boolean {
    if (!deadline) {
      return false;
    }
    return now.getTime() > deadline.getTime();
  }
}
