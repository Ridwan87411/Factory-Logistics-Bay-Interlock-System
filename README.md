# Factory Logistics & Bay Interlock System

Internal operator console for multi-junction factory traffic control. The backend is Node.js + Express, the frontend is React + Vite, and the persistence path is MySQL.

## Run

```bash
npm install
npm run dev
```

The API runs on `http://localhost:4000` and the console on `http://localhost:5173`. The default `.env` behavior is an in-memory store for evaluation. To use MySQL, copy `backend/.env.example` to `backend/.env`, set `USE_IN_MEMORY=false`, configure credentials, and run `backend/schema.sql` first.

## Safety and domain design

- The domain engine in `backend/src/domain.js` has no HTTP or browser dependencies. It is responsible for signal safety, deterministic scoring, telemetry sequencing, and timed transitions.
- A phase never changes directly from GREEN to GREEN. Direction changes are `YELLOW` for 5 seconds, `ALL_RED` for 2 seconds, then the new paired direction becomes GREEN.
- NORTH/SOUTH and EAST/WEST are treated as opposing pairs, and the engine rejects crossing or conflicting greens. Clients submit commands; they cannot write signal states.
- Scheduling score is `10 × queue size + 3 × highest vehicle priority + wait seconds / 10 + starvation bonus`. Vehicle priority is EMPLOYEE_VEHICLE=1, FORKLIFT=2, TRUCK=4, EMERGENCY=20. The current implementation keeps the score function deterministic and the API-ready for a scheduler tick.
- Each junction has an async lock, serializing telemetry, operator commands, and controller ACKs per junction. Different junctions can progress concurrently. Duplicate event IDs are rejected idempotently; stale sequence numbers are audited and ignored; queues are clamped at zero.
- In AUTOMATIC and EMERGENCY mode, the simulated controller acknowledges each requested stage asynchronously after 250ms, so the console visibly shows YELLOW for 5 seconds and ALL_RED for 2 seconds. In MANUAL mode, the operator must use the controller panel to send ACK/NACK/OFFLINE. `NACK` or `OFFLINE` forces all actual signals RED and mode `FAIL_SAFE`. A real adapter can replace the simulation endpoint without changing the domain engine.

## Arbitration and recovery

Manual commands enter the same serialized command lane as telemetry. A manual request can only become active after the mandatory clearance sequence. `RETURN_TO_AUTOMATIC` cancels manual mode; manual expiry is represented by `manualExpiresAt` and should be enforced by the scheduler tick. An emergency arrival always changes mode to `EMERGENCY` and queues a safe preemption; it wins over manual mode. Conflicting operator commands are last-write-wins at the command boundary, but never skip clearance.

Junction state, telemetry event IDs, and immutable audit rows are persisted in MySQL. On restart, the API loads persisted desired/actual signals, mode, queues, and transition metadata. The transition's stage timestamp lets the scheduler resume from the correct point; if the controller is unavailable, `FAIL_SAFE` is retained until an ACK. For a production deployment, use a MySQL transaction with `SELECT ... FOR UPDATE` around the junction row and an outbox for controller commands.

## API highlights

- `POST /api/telemetry/events`
- `POST /api/junctions/:id/commands`
- `POST /api/controller/ack`
- `GET /api/junctions/:id/history?event_type=...&direction=...&mode=...`
- `POST /api/junctions`

Run the framework-free safety tests with `npm test`.

## Safety condition checklist

| Condition | Implementation | Visible in console |
|---|---|---|
| No conflicting greens | `assertSafeSignals()` rejects NORTH/SOUTH and EAST/WEST crossing greens | Safety contract card 01 |
| Mandatory signal sequence | `requestDirection()` and `tickTransition()` enforce YELLOW 5s and ALL_RED 2s | Map transition label and card 02 |
| No direct state writes | UI calls telemetry, command, or controller endpoints only | Card 03 |
| Desired vs actual | Junction stores both signal maps; ACK synchronizes actual state | Map shows `desired` when diverged and card 04 |
| Queue cannot be negative | Telemetry ingestion clamps queue values with `Math.max(0, ...)` | Queue panel and card 05 |
| Idempotency | Event IDs are stored and duplicate IDs are ignored | Audit history and card 06 |
| Concurrency safety | Async per-junction locks serialize state changes | Card 07 and stress-test button |
| Non-blocking timer | Transition interval and delayed ACK use asynchronous timers | Card 08 |
| Crash recovery | MySQL stores state, transition metadata, telemetry IDs, and audit records | Card 09 |

The operator console explains the active mode, queue meaning, controller state, and vehicle priority order in plain language beside the map. Queue counts represent vehicles waiting to cross; they do not directly write a signal. The scheduler combines queue size, vehicle priority, wait time, and starvation protection before requesting a safe transition.
