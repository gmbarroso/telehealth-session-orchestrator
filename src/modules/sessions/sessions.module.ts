import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { SessionsController } from './controllers/sessions.controller';
import { BillingEventRepository } from './repositories/billing-event.repository';
import { SessionEventRepository } from './repositories/session-event.repository';
import { SessionRepository } from './repositories/session.repository';
import { BillingEvent, BillingEventSchema } from './schemas/billing-event.schema';
import { SessionEvent, SessionEventSchema } from './schemas/session-event.schema';
import { Session, SessionSchema } from './schemas/session.schema';
import { BillingOrchestratorService } from './services/billing-orchestrator.service';
import { ReconnectPolicyService } from './services/reconnect-policy.service';
import { SessionStateMachineService } from './services/session-state-machine.service';
import { SessionsService } from './services/sessions.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Session.name, schema: SessionSchema },
      { name: SessionEvent.name, schema: SessionEventSchema },
      { name: BillingEvent.name, schema: BillingEventSchema },
    ]),
  ],
  controllers: [SessionsController],
  providers: [
    SessionRepository,
    SessionEventRepository,
    BillingEventRepository,
    ReconnectPolicyService,
    SessionStateMachineService,
    BillingOrchestratorService,
    SessionsService,
  ],
  exports: [SessionsService],
})
export class SessionsModule {}
