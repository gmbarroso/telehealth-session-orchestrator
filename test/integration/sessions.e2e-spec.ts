import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';

describe('Sessions API (integration)', () => {
  let app: INestApplication;
  let mongo: MongoMemoryServer;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    process.env.MONGO_URI = mongo.getUri();
    process.env.SESSION_RECONNECT_GRACE_SECONDS = '30';

    const { AppModule } = await import('../../src/app.module');

    const moduleFixture = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true }), AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }

    if (mongo) {
      await mongo.stop();
    }
  });

  it('executes happy path with reconnect and billing idempotency', async () => {
    const createResponse = await request(app.getHttpServer())
      .post('/sessions')
      .send({ patientId: 'patient-1', providerId: 'provider-1' })
      .expect(201);

    const sessionId = createResponse.body._id as string;
    expect(createResponse.body.status).toBe('WAITING_FOR_PARTICIPANTS');

    await request(app.getHttpServer()).post(`/sessions/${sessionId}/connect`).send({}).expect(201);

    const disconnect = await request(app.getHttpServer())
      .post(`/sessions/${sessionId}/disconnect`)
      .send({ reason: 'network-jitter' })
      .expect(201);
    expect(disconnect.body.status).toBe('RECONNECTING');

    const reconnect = await request(app.getHttpServer())
      .post(`/sessions/${sessionId}/connect`)
      .send({})
      .expect(201);
    expect(reconnect.body.status).toBe('ACTIVE');

    const ended = await request(app.getHttpServer())
      .post(`/sessions/${sessionId}/end`)
      .send({ finalizationSource: 'integration-test' })
      .expect(201);
    expect(ended.body.status).toBe('ENDED');

    const billed = await request(app.getHttpServer())
      .post(`/sessions/${sessionId}/billing`)
      .send({ idempotencyKey: `billing:${sessionId}` })
      .expect(201);
    expect(billed.body.status).toBe('BILLED');

    const duplicate = await request(app.getHttpServer())
      .post(`/sessions/${sessionId}/billing`)
      .send({ idempotencyKey: `billing:${sessionId}` })
      .expect(201);
    expect(['BILLED', 'BILLING_PENDING']).toContain(duplicate.body.status);
  });

  it('keeps session ended when billing fails', async () => {
    const createResponse = await request(app.getHttpServer())
      .post('/sessions')
      .send({ patientId: 'patient-2', providerId: 'provider-2' })
      .expect(201);
    const sessionId = createResponse.body._id as string;

    await request(app.getHttpServer()).post(`/sessions/${sessionId}/connect`).send({}).expect(201);
    await request(app.getHttpServer()).post(`/sessions/${sessionId}/end`).send({}).expect(201);

    const failedBilling = await request(app.getHttpServer())
      .post(`/sessions/${sessionId}/billing`)
      .send({ idempotencyKey: `billing-fail:${sessionId}`, simulateFailure: true })
      .expect(201);

    expect(failedBilling.body.status).toBe('ENDED');
    expect(failedBilling.body.failureReason).toBe('BILLING_WRITE_FAILED');
  });
});
