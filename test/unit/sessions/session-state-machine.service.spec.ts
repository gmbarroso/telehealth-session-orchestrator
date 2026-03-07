import { SessionCommand } from '../../../src/modules/sessions/enums/session-command.enum';
import { SessionEndedReason } from '../../../src/modules/sessions/enums/session-ended-reason.enum';
import { SessionStatus } from '../../../src/modules/sessions/enums/session-status.enum';
import { SessionState } from '../../../src/modules/sessions/interfaces/session-state.interface';
import { ReconnectPolicyService } from '../../../src/modules/sessions/services/reconnect-policy.service';
import { SessionStateMachineService } from '../../../src/modules/sessions/services/session-state-machine.service';

describe('SessionStateMachineService', () => {
  const reconnectPolicy = {
    calculateDeadline: (date: Date) => new Date(date.getTime() + 30000),
    isReconnectAllowed: (now: Date, deadline?: Date) => !!deadline && now <= deadline,
    isReconnectExpired: (now: Date, deadline?: Date) => !!deadline && now > deadline,
  } as unknown as ReconnectPolicyService;

  const stateMachine = new SessionStateMachineService(reconnectPolicy);

  const baseState = (status: SessionStatus): SessionState => ({
    id: 'session-1',
    status,
    activeIntervals: [],
    billableDurationSeconds: 0,
    billingAttemptCount: 0,
  });

  it('transitions ACTIVE -> RECONNECTING -> ACTIVE within grace period', () => {
    const start = new Date('2026-03-06T10:00:00.000Z');
    const disconnected = stateMachine.transition(
      {
        ...baseState(SessionStatus.ACTIVE),
        activeIntervals: [{ startAt: start }],
      },
      SessionCommand.PARTICIPANT_DISCONNECT,
      { now: new Date('2026-03-06T10:05:00.000Z') },
    );

    expect(disconnected.toStatus).toBe(SessionStatus.RECONNECTING);

    const reconnected = stateMachine.transition(
      {
        ...baseState(SessionStatus.RECONNECTING),
        activeIntervals: disconnected.patch.activeIntervals ?? [],
        reconnectDeadline: disconnected.patch.reconnectDeadline,
      },
      SessionCommand.PARTICIPANT_RECONNECT,
      { now: new Date('2026-03-06T10:05:20.000Z') },
    );

    expect(reconnected.toStatus).toBe(SessionStatus.ACTIVE);
  });

  it('rejects reconnect after grace deadline', () => {
    expect(() => {
      stateMachine.transition(
        {
          ...baseState(SessionStatus.RECONNECTING),
          reconnectDeadline: new Date('2026-03-06T10:00:10.000Z'),
        },
        SessionCommand.PARTICIPANT_RECONNECT,
        { now: new Date('2026-03-06T10:01:00.000Z') },
      );
    }).toThrow('Invalid transition: PARTICIPANT_RECONNECT from RECONNECTING');
  });

  it('supports idempotent duplicate end-session', () => {
    const result = stateMachine.transition(baseState(SessionStatus.ENDED), SessionCommand.END_SESSION, {
      now: new Date(),
    });

    expect(result.idempotent).toBe(true);
    expect(result.toStatus).toBe(SessionStatus.ENDED);
  });

  it('moves BILLING_PENDING -> ENDED on billing failure preserving ended state', () => {
    const result = stateMachine.transition(
      {
        ...baseState(SessionStatus.BILLING_PENDING),
        endedReason: SessionEndedReason.COMPLETED,
      },
      SessionCommand.BILLING_FAILED,
      {
        metadata: { errorMessage: 'provider timeout' },
      },
    );

    expect(result.toStatus).toBe(SessionStatus.ENDED);
    expect(result.patch.lastBillingError).toBe('provider timeout');
  });
});
