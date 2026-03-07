# Part 2 — MongoDB Optimization (Pragmatic Bonus)

## Related docs

- [Project README](../README.md)
- [Architecture](architecture.md)
- [Part 1 — Telehealth Reliability](telehealth-reliability.md)

## Purpose and scope

This bonus part focuses on **MongoDB performance, reliability, and operational scaling** for the current telehealth session orchestrator.

This is intentionally right-sized:
- keep Part 1 as the strongest deliverable
- avoid premature distributed complexity
- document concrete optimizations

## Context recap

Current domain model:
- `sessions` = current source of truth for operational state
- `session_events` = immutable lifecycle transition history
- `billing_events` = billing audit + deduplication trace

Current reliability controls already in place:
- optimistic locking (`__v`) on session updates
- bounded retries on write conflicts
- deterministic billing dedupe keys with unique index
- transition/event persistence for auditability

---

## 1) Likely query patterns

### Hot-path reads/writes

1. **Session command execution**
   - Read: `sessions.findById(id)`
   - Write: guarded partial update with version check
   - Write: append one `session_events` record

2. **Billing request path**
   - Write: create `billing_events` with unique `dedupeKey`
   - Read-on-duplicate: lookup existing `billing_events` by `dedupeKey`
   - Write: state transition in `sessions`

3. **Operational support/debug**
   - Read session by id
   - Read recent events by `sessionId` sorted by time
   - Read recent billing events by `sessionId`

### Lower-frequency queries (likely next)

- list sessions by `providerId` or `patientId` in time windows
- list sessions by status (`RECONNECTING`, `BILLING_PENDING`) for operations
- dashboards for transition retry and billing failures

---

## 2) Index strategy

## Already present (good baseline)

- `sessions`: `{ status: 1, reconnectDeadline: 1 }`
- `session_events`: `{ sessionId: 1, occurredAt: -1 }`
- `billing_events`: unique `{ dedupeKey: 1 }`
- `billing_events`: `{ sessionId: 1, createdAt: -1 }`

These align well with current behavior.

## Suggested incremental indexes (only when needed)

Add only if those queries are introduced:

```ts
// sessions: provider timeline
SessionSchema.index({ providerId: 1, createdAt: -1 });

// sessions: patient timeline
SessionSchema.index({ patientId: 1, createdAt: -1 });

// sessions: operations queue for stalled billing
SessionSchema.index({ status: 1, updatedAt: -1 });
```

Tradeoff:
- more indexes improve reads
- every extra index increases write cost on session transitions

Given current workload, defer these until query evidence exists.

---

## 3) Document modeling tradeoffs

### Current approach (recommended for this stage)

- Keep `sessions` lean as mutable operational state
- Keep immutable append-only logs in `session_events` and `billing_events`
- Store active intervals in `sessions.activeIntervals` for billable duration correctness

Why this is strong:
- clean separation of “current truth” vs “historical trace”
- avoids overengineering with external event infrastructure

### Growth risk to watch

`activeIntervals` may grow for very long sessions with frequent reconnects.

Mitigation options (later):
- cap interval metadata retained in `sessions` and keep full detail in `session_events`
- pre-aggregate billable duration in periodic checkpoints

---

## 4) High-write event handling

Current behavior writes one `session_events` document per transition.

This is acceptable now because:
- write rate is likely modest in assessment/prototype scope
- auditability is more important than write optimization

If write throughput grows significantly:
1. batch non-critical analytical events (not domain transitions)
2. add archival pipeline for old events
3. consider outbox pattern only when cross-service delivery is required

Do **not** introduce Kafka/SQS yet for this assessment.

---

## 5) Deduplication and idempotency patterns

Current billing dedupe pattern is solid:
- deterministic key (`idempotencyKey` or `billing:<sessionId>`)
- unique index guarantees single accepted billing request per key
- duplicate requests are handled as idempotent

Recommended hardening (small improvement):
- standardize dedupe key generation in one utility
- include a bounded namespace format, e.g. `billing:v1:<sessionId>:<clientKey?>`

---

## 6) Pagination and query strategy

For event history, prefer keyset pagination over skip/limit on large collections.

Example (session events):

```ts
// afterOccurredAt is optional cursor
await sessionEventModel
  .find({
    sessionId,
    ...(afterOccurredAt ? { occurredAt: { $lt: afterOccurredAt } } : {}),
  })
  .sort({ occurredAt: -1 })
  .limit(pageSize)
  .lean();
```

Why:
- stable pagination under concurrent writes
- lower cost than deep `skip`

---

## 7) Partial update strategy and contention

Current strategy (good):
- read document
- transition in memory
- `findOneAndUpdate({_id, __v}, {$set: patch, $inc: {__v: 1}})`
- retry bounded times on version conflict

This provides practical concurrency safety without full transactions.

When to consider Mongo transactions:
- if strict atomicity is required across multiple collections in one command
- and conflict complexity cannot be managed with current retry + idempotency model

For this assessment, current approach is the right tradeoff.

---

## 8) TTL and data lifecycle

### Recommendation now

Do not apply TTL to core business audit records yet (`session_events`, `billing_events`) unless retention policy is explicitly defined.

Reason:
- telehealth + billing domains often require explicit retention controls
- accidental TTL can remove data needed for investigation/compliance

### Optional future TTL

If policy allows, apply TTL only to low-value operational artifacts (e.g., temporary debug snapshots), not financial or core lifecycle logs.

---

## 9) Operational concerns and monitoring

Track these Mongo-focused signals:
- p95/p99 transition write latency
- optimistic lock retry rate (`sessions.transition.retry`)
- duplicate billing request rate
- failed billing write rate
- index usage / slow query logs

Operational alerts (practical):
- sustained increase in transition retries
- sudden increase in billing failures
- reconnect timeout spike during incident window

---

## 10) Optimize now vs later

## Optimize now (high value, low cost)

1. Verify index coverage for current query paths (already strong)
2. Add keyset pagination pattern for event listing endpoints when added
3. Keep optimistic lock + retry metrics visible
4. Add runbook notes for conflict and billing-failure spikes

## Defer (premature for current scope)

1. Multi-region topology tuning
2. Sharding strategy
3. Event-stream infrastructure for transition fanout
4. Aggressive archival and tiered storage

---

## What is implemented vs proposed

### Implemented in this project
- session optimistic lock updates
- transition retries
- session event append on transitions
- billing dedupe via unique key
- core supporting indexes in schemas

### Proposed in this bonus part
- additional secondary indexes for provider/patient timeline queries
- keyset pagination strategy for event APIs
- retention governance guidance before TTL
- operational monitoring and scale-forward plan

---

## Lead Engineer rationale

This approach intentionally favors **clarity, correctness, and reliability** over early complexity:
- it keeps write correctness and auditability first
- it acknowledges real scaling risks without overbuilding
- it draws a clear line between what is production-ready now and what should be introduced only with observed load

That is the right posture for a time-boxed assessment where Part 1 quality is the priority.
