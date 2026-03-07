# telehealth-session-orchestrator

Reliability-focused backend prototype for telehealth session orchestration.

This submission prioritizes **Part 1**: explicit session lifecycle control, reconnect behavior, billing consistency, and operational visibility. The architecture is a **modular monolith** in NestJS with event-oriented domain modeling inside the service boundary.

## Why this stack

### Why NestJS

- Clear module boundaries and DI make domain orchestration testable.
- Consistent patterns for controllers/services/repositories reduce accidental complexity under time pressure.
- Strong TypeScript support helps keep transition rules explicit and safe.

### Why MongoDB

- Fits mixed workload: mutable operational state (`sessions`) plus append-only audit/event records.
- Fast iteration for schema-backed domain modeling with Mongoose.
- Natural fit for idempotency traces and high-write event logs in this assessment context.

## Architecture positioning

- **Style**: modular monolith (not microservices)
- **Domain model**:
	- `Session` = current operational truth
	- `SessionEvent` = immutable lifecycle audit trail
	- `BillingEvent` = billing trace + dedupe safety
- **Reliability approach**: explicit state machine + idempotent command handling + optimistic locking + structured observability

## Documentation map

- [Architecture](docs/architecture.md)
- [Part 1 — Telehealth Reliability](docs/telehealth-reliability.md)
- [Part 2 — MongoDB Optimization (Bonus)](docs/mongodb-optimization.md)
- [Docker Short Guide](docs/docker-short-guide.md)

## Module structure (high level)

- `src/modules/sessions`: lifecycle commands, state machine, reconnect policy, billing orchestration
- `src/modules/observability`: request context, structured logs, metrics hooks
- `src/modules/health`: liveness endpoint
- `src/common`: global exception filter
- `src/config`: environment configuration and validation

## Running the project

### Local Node run

1. Copy `.env.example` to `.env`
2. Set `MONGO_URI` (local Mongo or Atlas)
3. Install dependencies: `npm install`
4. Start API: `npm run start:dev`

### Docker run (single command)

1. Copy `.env.example` to `.env` (optional if defaults are fine)
2. Run: `docker compose up --build`
3. API: `http://localhost:3000`
4. Swagger: `http://localhost:3000/docs`

Notes:
- API-to-Mongo connection inside Docker uses `MONGO_URI=mongodb://mongo:27017/telehealth`.
- Mongo data is persisted via named volume `mongo_data`.

## Main API endpoints

- `GET /health`
- `POST /sessions`
- `GET /sessions/:id`
- `POST /sessions/:id/connect`
- `POST /sessions/:id/disconnect`
- `POST /sessions/:id/heartbeat`
- `POST /sessions/:id/end`
- `POST /sessions/:id/billing`
- `GET /docs` (Swagger UI)

## Test strategy

- Unit tests validate transition correctness and billing idempotency behavior.
- Integration tests validate core end-to-end flows (happy path + billing failure path).

Run:
- `npm test`
- `npm run test:integration`

## Implemented vs intentionally out of scope

### Implemented now

- Explicit command-driven session state machine with guarded transitions
- Reconnect grace period handling (`RECONNECTING` with deadline)
- Billing dedupe via deterministic key + unique index
- Partial failure handling (session end decoupled from billing completion)
- Auditability through `SessionEvent` and `BillingEvent`
- Structured logs with request/correlation context

### Intentionally out of scope (for assessment focus)

- Real external telehealth vendor integration
- Real payment provider integration
- Authentication/authorization layer
- Distributed event bus / microservice decomposition
- Advanced autoscaling/sharding implementation

## Bonus deliverables (proportional)

- **Part 2**: MongoDB optimization and scale/reliability analysis in `docs/mongodb-optimization.md`
- **Part 3 (planned)**: AI workflow safety and versioning framework (rollout, regression monitoring, fallback strategy, and clinical-adjacent risk controls). This is documented as proposed scope and intentionally not implemented in code in this assessment submission.

