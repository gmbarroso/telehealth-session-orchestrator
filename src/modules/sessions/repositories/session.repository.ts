import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Session, SessionDocument } from '../schemas/session.schema';

@Injectable()
export class SessionRepository {
  constructor(
    @InjectModel(Session.name)
    private readonly sessionModel: Model<SessionDocument>,
  ) {}

  async create(data: Partial<Session>): Promise<SessionDocument> {
    return this.sessionModel.create(data);
  }

  async findByIdOrThrow(sessionId: string): Promise<SessionDocument> {
    const session = await this.sessionModel.findById(sessionId).exec();
    if (!session) {
      throw new NotFoundException(`Session ${sessionId} not found`);
    }
    return session;
  }

  async patchWithOptimisticLock(
    session: SessionDocument,
    patch: Partial<Session>,
  ): Promise<SessionDocument> {
    const updated = await this.sessionModel
      .findOneAndUpdate(
        { _id: session._id, __v: session.__v },
        { $set: patch, $inc: { __v: 1 } },
        { returnDocument: 'after' },
      )
      .exec();

    if (!updated) {
      throw new ConflictException('Session changed concurrently. Retry command.');
    }

    return updated;
  }
}
