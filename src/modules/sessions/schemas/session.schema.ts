import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { SessionEndedReason } from '../enums/session-ended-reason.enum';
import { SessionFailureReason } from '../enums/session-failure-reason.enum';
import { SessionStatus } from '../enums/session-status.enum';

@Schema({ _id: false })
export class ActiveIntervalEmbedded {
  @Prop({ required: true, type: Date })
  startAt!: Date;

  @Prop({ required: false, type: Date })
  endAt?: Date;
}

const ActiveIntervalSchema = SchemaFactory.createForClass(ActiveIntervalEmbedded);

@Schema({ collection: 'sessions', timestamps: true })
export class Session {
  @Prop({ required: true })
  patientId!: string;

  @Prop({ required: true })
  providerId!: string;

  @Prop({ required: true, enum: SessionStatus, default: SessionStatus.CREATED })
  status!: SessionStatus;

  @Prop({ type: Date, required: false })
  startedAt?: Date;

  @Prop({ type: Date, required: false })
  endedAt?: Date;

  @Prop({ type: String, enum: SessionEndedReason, required: false })
  endedReason?: SessionEndedReason;

  @Prop({ type: String, enum: SessionFailureReason, required: false })
  failureReason?: SessionFailureReason;

  @Prop({ type: Date, required: false })
  disconnectedAt?: Date;

  @Prop({ type: Date, required: false })
  reconnectDeadline?: Date;

  @Prop({ type: Date, required: false })
  lastHeartbeatAt?: Date;

  @Prop({ type: [ActiveIntervalSchema], default: [] })
  activeIntervals!: ActiveIntervalEmbedded[];

  @Prop({ type: Number, default: 0 })
  billableDurationSeconds!: number;

  @Prop({ type: Number, default: 0 })
  billingAttemptCount!: number;

  @Prop({ type: String, required: false })
  finalizationSource?: string;

  @Prop({ type: String, required: false })
  lastBillingError?: string;
}

export type SessionDocument = HydratedDocument<Session>;
export const SessionSchema = SchemaFactory.createForClass(Session);
SessionSchema.index({ status: 1, reconnectDeadline: 1 });
