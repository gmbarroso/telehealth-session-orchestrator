import { BadRequestException } from '@nestjs/common';
import { SessionCommand } from '../enums/session-command.enum';
import { SessionStatus } from '../enums/session-status.enum';

export class InvalidSessionTransitionError extends BadRequestException {
  constructor(
    command: SessionCommand,
    fromStatus: SessionStatus,
    details?: Record<string, unknown>,
  ) {
    super({
      message: `Invalid transition: ${command} from ${fromStatus}`,
      code: 'INVALID_SESSION_TRANSITION',
      command,
      fromStatus,
      details,
    });
  }
}
