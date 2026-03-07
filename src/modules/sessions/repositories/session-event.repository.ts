import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { SessionCommand } from '../enums/session-command.enum';
import { SessionEventType } from '../enums/session-event-type.enum';
import { SessionStatus } from '../enums/session-status.enum';
import { SessionEvent, SessionEventDocument } from '../schemas/session-event.schema';

interface CreateSessionEventInput {
  sessionId: string;
  type: SessionEventType;
  command: SessionCommand;
  fromStatus: SessionStatus;
  toStatus: SessionStatus;
  metadata: Record<string, unknown>;
  requestId?: string;
  correlationId?: string;
}

@Injectable()
export class SessionEventRepository {
  constructor(
    @InjectModel(SessionEvent.name)
    private readonly sessionEventModel: Model<SessionEventDocument>,
  ) {}

  async create(input: CreateSessionEventInput): Promise<SessionEventDocument> {
    return this.sessionEventModel.create({
      ...input,
      sessionId: new Types.ObjectId(input.sessionId),
      occurredAt: new Date(),
    });
  }
}
