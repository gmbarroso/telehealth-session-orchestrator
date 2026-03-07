import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ConnectSessionDto } from '../dto/connect-session.dto';
import { CreateSessionDto } from '../dto/create-session.dto';
import { DisconnectSessionDto } from '../dto/disconnect-session.dto';
import { EndSessionDto } from '../dto/end-session.dto';
import { GenerateBillingDto } from '../dto/generate-billing.dto';
import { HeartbeatSessionDto } from '../dto/heartbeat-session.dto';
import { SessionsService } from '../services/sessions.service';

@Controller('sessions')
export class SessionsController {
  constructor(private readonly sessionsService: SessionsService) {}

  @Post()
  create(@Body() dto: CreateSessionDto) {
    return this.sessionsService.createSession(dto);
  }

  @Get(':id')
  getById(@Param('id') id: string) {
    return this.sessionsService.getSession(id);
  }

  @Post(':id/connect')
  connect(@Param('id') id: string, @Body() dto: ConnectSessionDto) {
    return this.sessionsService.connectSession(id, dto.source);
  }

  @Post(':id/disconnect')
  disconnect(@Param('id') id: string, @Body() dto: DisconnectSessionDto) {
    return this.sessionsService.disconnectSession(id, dto.reason);
  }

  @Post(':id/heartbeat')
  heartbeat(@Param('id') id: string, @Body() dto: HeartbeatSessionDto) {
    return this.sessionsService.heartbeatSession(id, dto.source);
  }

  @Post(':id/end')
  end(@Param('id') id: string, @Body() dto: EndSessionDto) {
    return this.sessionsService.endSession(id, dto);
  }

  @Post(':id/billing')
  billing(@Param('id') id: string, @Body() dto: GenerateBillingDto) {
    return this.sessionsService.generateBilling(id, dto);
  }
}
