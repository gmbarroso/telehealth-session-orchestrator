import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { BillingEventType } from '../enums/billing-event-type.enum';
import { BillingEvent, BillingEventDocument } from '../schemas/billing-event.schema';

interface CreateBillingEventInput {
  sessionId: string;
  dedupeKey: string;
  type: BillingEventType;
  result: 'PENDING' | 'SUCCEEDED' | 'FAILED';
  attempt: number;
  errorMessage?: string;
  requestId?: string;
  correlationId?: string;
}

@Injectable()
export class BillingEventRepository {
  constructor(
    @InjectModel(BillingEvent.name)
    private readonly billingEventModel: Model<BillingEventDocument>,
  ) {}

  async createIfNotExists(
    input: CreateBillingEventInput,
  ): Promise<{ event: BillingEventDocument; created: boolean }> {
    try {
      const event = await this.billingEventModel.create({
        ...input,
        sessionId: new Types.ObjectId(input.sessionId),
      });
      return { event, created: true };
    } catch (error: unknown) {
      const mongoError = error as { code?: number };
      if (mongoError.code !== 11000) {
        throw error;
      }

      const event = await this.billingEventModel.findOne({ dedupeKey: input.dedupeKey }).exec();
      if (!event) {
        throw error;
      }

      return { event, created: false };
    }
  }

  async create(input: CreateBillingEventInput): Promise<BillingEventDocument> {
    return this.billingEventModel.create({
      ...input,
      sessionId: new Types.ObjectId(input.sessionId),
    });
  }
}
