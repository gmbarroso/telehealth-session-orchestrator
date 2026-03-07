# Architecture

## Related docs

- [Project README](../README.md)
- [Part 1 — Telehealth Reliability](telehealth-reliability.md)
- [Part 2 — MongoDB Optimization (Bonus)](mongodb-optimization.md)

## 1) Architecture style

This solution is a **modular monolith** built with NestJS.

Why this choice for the assessment:
- keeps domain logic explicit and easy to reason about
- reduces operational overhead versus microservices
- supports strong reliability behavior under time constraints

This is **not** a distributed event-driven architecture. It uses event-oriented modeling internally for auditability and consistency.

---

## 2) Module boundaries

### `sessions` module

Owns telehealth session lifecycle and billing orchestration:
- command handling through `SessionsService`
- transition rules in `SessionStateMachineService`
- reconnect window logic in `ReconnectPolicyService`
- billing idempotency/orchestration in `BillingOrchestratorService`

### `observability` module

Owns cross-cutting visibility concerns:
- request context propagation (`requestId`, `correlationId`)
- structured logging
- simple metrics hooks for transition/billing counters and timings

### `health` module

Provides liveness endpoint:
- `GET /health`

### Shared/common

- global exception filter for consistent error responses
- environment configuration + validation

---

## 3) Data model overview

### `sessions` collection (mutable operational truth)

Represents the latest state:
- status, timing, reconnect metadata
- active intervals and billable duration
- billing attempts and last billing error

### `session_events` collection (immutable lifecycle history)

One record per significant transition:
- command
- from/to status
- metadata
- request/correlation identifiers
- occurrence timestamp

### `billing_events` collection (financial trace + dedupe)

Captures billing request lifecycle:
- deterministic `dedupeKey` (unique)
- request/success/failure event types
- attempt count and failure details

This split keeps current state fast to read while preserving full transition traceability.

---

## 4) Session state machine approach

Lifecycle changes are command-driven and validated centrally.

Core statuses:
- `CREATED`
- `WAITING_FOR_PARTICIPANTS`
- `CONNECTING`
- `ACTIVE`
- `RECONNECTING`
- `ENDED`
- `BILLING_PENDING`
- `BILLED`
- `FAILED`
- `CANCELLED`

Key design choices:
- explicit allowed transitions only
- invalid transitions return domain-specific errors
- idempotent handling for repeat commands where appropriate
- transition metadata included for audit/debugging

This favors correctness and explainability over generic workflow abstraction.

---

## 5) Idempotency strategy

### Session commands

Critical repeat commands are idempotent where needed (for example repeated end/finalization paths).

### Billing requests

Billing uses deterministic dedupe keys:
- client key when provided
- fallback format like `billing:<sessionId>`

A unique index on `billing_events.dedupeKey` prevents duplicate financial execution.

Result: duplicate billing calls become safe no-op behavior from a financial perspective.

---

## 6) Reconnect handling

Disconnect does not immediately end a session.

Flow:
1. `ACTIVE -> RECONNECTING`
2. set `disconnectedAt` and `reconnectDeadline`
3. reconnect allowed only within grace window
4. successful reconnect returns `RECONNECTING -> ACTIVE`
5. timeout path moves session to ended with reconnect timeout reason

This models real telehealth network instability without overreacting to short drops.

---

## 7) Billing consistency strategy

Session completion and billing completion are related but separate.

Flow:
- session can be successfully ended first
- billing request may succeed or fail afterward
- billing success transitions to `BILLED`
- billing failure returns to `ENDED` with failure metadata preserved

This prevents operational state corruption when financial side effects fail.

---

## 8) Partial failure strategy

The system intentionally supports partial success outcomes:
- session state remains authoritative even when billing write fails
- failure details are retained (`failureReason`, `lastBillingError`)
- retry remains possible via idempotent billing command path

This is a practical reliability pattern for healthcare/billing-sensitive workflows.

---

## 9) Consistency and contention handling

Session updates use optimistic locking (`__v`) with bounded retries.

Pattern:
- read session
- compute transition patch
- update with version predicate
- retry limited times on conflict

This is a good fit for a modular monolith with concurrent commands and avoids transaction-heavy complexity for current scope.

---

## 10) Observability design

Implemented baseline:
- structured JSON logs with request and correlation identifiers
- transition/billing metric hooks (counters/timings)
- consistent exception formatting
- health endpoint

Operational intent:
- detect transition retries/conflicts early
- monitor billing failure spikes
- monitor reconnect timeout ratio

---

## 11) Tradeoffs

### Why this is intentionally simple

- No distributed bus, no orchestration framework, no microservice split.
- Faster delivery.
- Strong reliability semantics where they matter most (state machine + idempotency + audit).

### Known limitations

- no auth layer in current scope
- no vendor integrations (telehealth platform, payments)
- metrics backend integration is minimal (hooks, not full dashboards in repo)

These are intentional scope controls to protect Part 1 quality.

---

## 12) Implemented now vs future enhancements

### Implemented now

- explicit session state machine
- reconnect grace policy
- billing dedupe + event trace
- partial-failure-safe finalization
- optimistic locking + retries
- baseline observability

### Future enhancements (if product scope expands)

- authorization + tenancy boundaries
- richer SLO dashboards and alert automation
- stronger read models for operator workflows
- outbox/event streaming only when cross-service integration is required
- retention policies and archival strategy for long-term audit datasets

---

## Lead Engineer rationale

This architecture is optimized for assessment goals: reliability-first behavior, explicit domain transitions, operational transparency, and pragmatic delivery speed.

It avoids overengineering while leaving clean seams for future scale and integration work.
