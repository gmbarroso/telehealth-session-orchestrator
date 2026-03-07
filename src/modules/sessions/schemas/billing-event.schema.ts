import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { BillingEventType } from '../enums/billing-event-type.enum';

@Schema({ collection: 'billing_events', timestamps: true })
export class BillingEvent {
  @Prop({ type: Types.ObjectId, ref: 'Session', required: true, index: true })
  sessionId!: Types.ObjectId;

  @Prop({ required: true, unique: true, index: true })
  dedupeKey!: string;

  @Prop({ required: true, enum: BillingEventType })
  type!: BillingEventType;

  @Prop({ required: true, enum: ['PENDING', 'SUCCEEDED', 'FAILED'] })
  result!: 'PENDING' | 'SUCCEEDED' | 'FAILED';

  @Prop({ required: true, type: Number })
  attempt!: number;

  @Prop({ required: false, type: Number })
  amountCents?: number;

  @Prop({ required: false, type: String })
  currency?: string;

  @Prop({ required: false, type: String })
  errorMessage?: string;

  @Prop({ required: false })
  requestId?: string;

  @Prop({ required: false })
  correlationId?: string;
}

export type BillingEventDocument = HydratedDocument<BillingEvent>;
export const BillingEventSchema = SchemaFactory.createForClass(BillingEvent);
BillingEventSchema.index({ sessionId: 1, createdAt: -1 });
