# telehealth-session-orchestrator

Pragmatic NestJS modular monolith focused on session lifecycle reliability for telehealth.

## Stack

- Node.js + TypeScript + NestJS
- MongoDB + Mongoose
- Validation with class-validator
- Jest unit/integration tests

## Run locally

1. Copy `.env.example` to `.env`
2. Ensure `MONGO_URI` points to a running MongoDB instance
3. Install deps: `npm install`
4. Start in dev mode: `npm run start:dev`

## API

- `POST /sessions`
- `GET /sessions/:id`
- `POST /sessions/:id/connect`
- `POST /sessions/:id/disconnect`
- `POST /sessions/:id/heartbeat`
- `POST /sessions/:id/end`
- `POST /sessions/:id/billing`
- `GET /health`

## Reliability highlights

- Explicit state machine with guarded transitions
- Reconnect grace period policy (configurable)
- Billing idempotency via deterministic `dedupeKey` + unique index
- Session lifecycle and billing decoupled for partial failure handling
- Immutable `SessionEvent` + `BillingEvent` audit trail
- Structured logs with request/correlation IDs

## Tests

- `npm test`
- `npm run test:integration`

## Notes for interview

The implementation is intentionally a practical modular monolith: explicit domain transitions, clear idempotency boundaries, and observability hooks without introducing distributed-system complexity.
