import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { SessionCommand } from '../enums/session-command.enum';
import { SessionEventType } from '../enums/session-event-type.enum';
import { SessionStatus } from '../enums/session-status.enum';

@Schema({ collection: 'session_events', timestamps: false })
export class SessionEvent {
  @Prop({ type: Types.ObjectId, ref: 'Session', required: true, index: true })
  sessionId!: Types.ObjectId;

  @Prop({ required: true, enum: SessionEventType })
  type!: SessionEventType;

  @Prop({ required: true, enum: SessionCommand })
  command!: SessionCommand;

  @Prop({ required: true, enum: SessionStatus })
  fromStatus!: SessionStatus;

  @Prop({ required: true, enum: SessionStatus })
  toStatus!: SessionStatus;

  @Prop({ type: Object, default: {} })
  metadata!: Record<string, unknown>;

  @Prop({ required: false })
  requestId?: string;

  @Prop({ required: false })
  correlationId?: string;

  @Prop({ required: true, type: Date, default: () => new Date() })
  occurredAt!: Date;
}

export type SessionEventDocument = HydratedDocument<SessionEvent>;
export const SessionEventSchema = SchemaFactory.createForClass(SessionEvent);
SessionEventSchema.index({ sessionId: 1, occurredAt: -1 });
