# Part 1 — Telehealth Reliability

## Related docs

- [Project README](../README.md)
- [Architecture](architecture.md)
- [Part 2 — MongoDB Optimization (Bonus)](mongodb-optimization.md)

## 1) Problem framing

Telehealth session orchestration is reliability-sensitive because multiple failure classes happen at the same time:

- participants disconnect and reconnect unpredictably
- clients retry commands, creating duplicates
- lifecycle completion and billing side effects can diverge
- race conditions can occur between concurrent updates

The core objective of Part 1 is to make lifecycle behavior **explicit, deterministic, and auditable** while staying pragmatic under delivery constraints.

---

## 2) Revised session state model

Implemented statuses:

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

Design intent:
- separate live operational states from terminal/finalized states
- model reconnect as a first-class reliability state
- separate session ending from billing completion

---

## 3) Transition model (command-driven)

Transitions are centralized in an explicit state machine service.

Representative transition set:

- `MARK_WAITING`: `CREATED -> WAITING_FOR_PARTICIPANTS`
- `CONNECT_PARTICIPANT`: `CREATED|WAITING_FOR_PARTICIPANTS -> CONNECTING`
- `MARK_ACTIVE`: `CONNECTING|WAITING_FOR_PARTICIPANTS -> ACTIVE`
- `PARTICIPANT_DISCONNECT`: `ACTIVE -> RECONNECTING`
- `PARTICIPANT_RECONNECT`: `RECONNECTING -> ACTIVE` (guard: reconnect window valid)
- `EXPIRE_RECONNECT`: `RECONNECTING -> ENDED` (guard: reconnect window expired)
- `END_SESSION`: active lifecycle states -> `ENDED`
- `REQUEST_BILLING`: `ENDED|BILLING_PENDING -> BILLING_PENDING`
- `BILLING_SUCCEEDED`: `BILLING_PENDING -> BILLED`
- `BILLING_FAILED`: `BILLING_PENDING -> ENDED`

Invalid transitions are rejected with domain-specific errors (`INVALID_SESSION_TRANSITION`).

---

## 4) Reconnect behavior

Reconnect is modeled explicitly to prevent premature session termination.

Flow:
1. On disconnect from `ACTIVE`, transition to `RECONNECTING`
2. Record:
   - `disconnectedAt`
   - `reconnectDeadline`
3. Allow reconnect only if `now <= reconnectDeadline`
4. If reconnect succeeds in time, return to `ACTIVE`
5. If deadline expires, end with `endedReason=RECONNECT_TIMEOUT`

Why this matters:
- protects user experience during short network instability
- preserves deterministic finalization when reconnect never occurs

---

## 5) Duplicate billing prevention and idempotency

### Billing idempotency

Billing requests use deterministic dedupe keys:
- client-provided idempotency key if present
- fallback key format: `billing:<sessionId>`

`BillingEvent.dedupeKey` has a unique index, so duplicate financial execution is blocked at storage level.

### Command idempotency

Certain repeated commands return stable outcomes instead of reapplying side effects (for example repeated end/finalization scenarios).

This combination makes retry behavior safe for distributed clients.

---

## 6) Partial failure handling

Session completion and billing completion are intentionally decoupled.

Implemented behavior:
- session can be ended successfully
- billing request then executes independently
- if billing fails, session stays `ENDED`
- failure context is preserved (`failureReason`, `lastBillingError`)

Why this is important:
- operational truth remains correct even when financial side effect fails
- failure is visible and retryable without corrupting lifecycle history

---

## 7) Data model that supports reliability

- `sessions` = mutable operational truth
- `session_events` = immutable lifecycle transition log
- `billing_events` = immutable billing trace + dedupe safety

This split supports both fast current-state reads and post-incident reconstruction.

---

## 8) Realistic production failure modes

## Failure mode A: Duplicate end/billing requests

- **Cause**: retries, client reconnects, user double-clicks
- **Detection**:
  - repeated same-command events
  - duplicate dedupe-key attempts in billing events
- **Mitigation**:
  - idempotent transition handling
  - unique billing dedupe index

## Failure mode B: Reconnect vs finalization race

- **Cause**: concurrent reconnect and end/timeout commands
- **Detection**:
  - optimistic lock conflicts
  - elevated transition retry metric
- **Mitigation**:
  - version-checked updates (`__v`)
  - bounded retry strategy
  - centralized transition guards

## Failure mode C: Session ended but billing write fails

- **Cause**: downstream billing timeout/provider write issue
- **Detection**:
  - `billing_events` with failure result
  - session fields `failureReason=BILLING_WRITE_FAILED` and `lastBillingError`
- **Mitigation**:
  - keep session in `ENDED`
  - preserve audit trail
  - allow explicit retry path

## Failure mode D: Stale heartbeat/inconsistent lifecycle command

- **Cause**: delayed client calls from stale state
- **Detection**:
  - invalid transition responses
  - heartbeat from non-live state
- **Mitigation**:
  - strict state guards
  - reject invalid commands
  - audit event logging for debugging

## Failure mode E: Network instability burst

- **Cause**: regional jitter or mobile-network degradation
- **Detection**:
  - elevated `RECONNECTING` transitions
  - higher reconnect-timeout ratio
- **Mitigation**:
  - grace window reconnect policy
  - monitor timeout spikes and tune reconnect window carefully

---

## 9) SLOs, alerts, and dashboards

## Suggested SLOs

- Transition write success: `>= 99.9%`
- Reconnect timeout ratio during incident windows: `< 2%`
- Billing request success (excluding known downstream incidents): target threshold by business policy (for example `>= 99%`)

## Suggested alerts

- sustained increase in `sessions.transition.retry`
- spike in `billing.request.failed`
- spike in invalid transition errors
- reconnect timeout ratio above threshold

## Suggested dashboards

1. **Lifecycle reliability dashboard**
   - transitions/sec
   - invalid transitions
   - conflict retries
   - p95 transition latency

2. **Reconnect health dashboard**
   - `ACTIVE -> RECONNECTING` rate
   - reconnect success vs timeout ratio
   - reconnect latency distribution

3. **Billing reliability dashboard**
   - billing requested/succeeded/failed counts
   - duplicate billing requests
   - billable duration distribution

---

## 10) Implemented vs proposed

### Implemented now

- explicit state machine with guarded transitions
- reconnect grace-period policy
- billing dedupe with unique key
- partial-failure-safe finalization
- optimistic locking + bounded retries
- structured logging and metric hooks

### Proposed next (not fully implemented in this assessment)

- richer operator dashboards backed by metrics store
- automated runbooks for retry/failure spikes
- broader load/performance testing under contention

---

## Lead Engineer rationale

The design emphasizes reliability-first behavior with minimal complexity:
- deterministic transition logic
- explicit idempotency boundaries
- auditable event history
- pragmatic failure containment

This delivers production-minded correctness for the assessment while avoiding architecture that is expensive to build and hard to defend under time pressure.
