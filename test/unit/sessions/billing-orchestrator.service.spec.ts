import { BillingOrchestratorService } from '../../../src/modules/sessions/services/billing-orchestrator.service';

describe('BillingOrchestratorService', () => {
  it('handles duplicate dedupe keys as idempotent', async () => {
    const createIfNotExists = jest
      .fn()
      .mockResolvedValueOnce({ event: { id: '1' }, created: true })
      .mockResolvedValueOnce({ event: { id: '1' }, created: false });

    const service = new BillingOrchestratorService(
      {
        createIfNotExists,
        create: jest.fn().mockResolvedValue({}),
      } as never,
      {
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
      } as never,
      {
        increment: jest.fn(),
        timing: jest.fn(),
        snapshot: jest.fn(),
      } as never,
    );

    const first = await service.execute({
      sessionId: 's1',
      dedupeKey: 'billing:s1',
      attempt: 1,
      simulateFailure: false,
    });

    const second = await service.execute({
      sessionId: 's1',
      dedupeKey: 'billing:s1',
      attempt: 1,
      simulateFailure: false,
    });

    expect(first.duplicateRequest).toBe(false);
    expect(second.duplicateRequest).toBe(true);
    expect(createIfNotExists).toHaveBeenCalledTimes(2);
  });
});
