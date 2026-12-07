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

## 1. Architecture & Concurrency Strategy

The system is split into four layers:

- **Transport layer:** Express REST endpoints receive telemetry, operator commands, controller responses, junction creation requests, and history queries.
- **Domain layer:** `backend/src/domain.js` is framework-independent. It contains signal invariants, telemetry sequencing, queue updates, scoring, and the timed transition state machine. It can be tested without HTTP, React, or MySQL.
- **Persistence layer:** `backend/src/store.js` provides a memory store for local evaluation and a MySQL store for restart-safe operation. MySQL persists junction state, transition metadata, telemetry event IDs, vehicle-type counts, and immutable audit records.
- **Controller adapter:** The `/api/controller/ack` endpoint simulates a PLC/controller. It supports ACK, NACK, OFFLINE, and delayed responses while keeping `desiredSignals` separate from `actualSignals`.

Concurrency is serialized per junction with an asynchronous lock in `server.js`. Telemetry, manual commands, controller responses, and scheduler ticks for the same junction execute in order. Different junctions can continue independently. Duplicate event IDs are checked inside the same locked operation, preventing double queue increments. A production version should replace the in-process lock with a MySQL transaction and `SELECT ... FOR UPDATE`, plus an outbox for controller commands when multiple API instances are deployed.

## 2. Scheduling & State Machine

The scheduler uses this deterministic score for each direction:

```text
score = (10 × queue_size)
      + (3 × highest_vehicle_priority)
      + (wait_seconds ÷ 10)
      + starvation_bonus
```

Vehicle priority values are `EMPLOYEE_VEHICLE=1`, `FORKLIFT=2`, `TRUCK=4`, and `EMERGENCY=20`. The starvation bonus is `25` after a direction has waited for at least 60 seconds. Emergency arrivals also trigger an immediate safe preemption request instead of waiting for the normal score comparison.

The state machine never writes a conflicting green. NORTH/SOUTH form one phase and EAST/WEST form the other phase. A phase change is always:

```text
GREEN → YELLOW (5 seconds) → ALL_RED (2 seconds) → GREEN
```

There is no direct GREEN-to-GREEN transition. Timers run from the scheduler interval and asynchronous callbacks; HTTP handlers never call blocking `sleep()`.

AUTOMATIC and EMERGENCY transitions use the simulated controller adapter, which acknowledges each requested stage asynchronously. MANUAL mode requires the operator to choose the controller response. NACK or OFFLINE puts the junction into `FAIL_SAFE` with actual signals RED.

## 3. Crash Recovery Protocol

When `USE_IN_MEMORY=false`, MySQL stores the current mode, active direction, desired signals, actual signals, queues, vehicle-type counts, controller status, manual expiry, and transition object. Telemetry event IDs and audit records are also persisted.

If the process is killed during a transition:

1. The next process loads the saved transition stage and `stageStartedAt` timestamp.
2. The scheduler calculates the remaining YELLOW or ALL_RED time from that timestamp.
3. It resumes the mandatory stage instead of issuing a direct green command.
4. If desired and actual signals differ, the controller adapter must acknowledge the desired stage before actual signals are considered synchronized.
5. If the controller is unavailable, the system remains in a safe/degraded state and keeps actual signals RED where required.

For production, each state update and audit event should be committed in one MySQL transaction. A durable command outbox should ensure a controller command is not lost between the database commit and adapter delivery.

## 4. Assumptions, Questions & Requirement Issues

- A queue count represents vehicles currently waiting to cross, not every vehicle that has ever passed the road.
- `direction` means the vehicle entry/approach road: NORTH, SOUTH, EAST, or WEST.
- Vehicle type is tracked as a count by direction. Individual license plates, physical vehicle IDs, and exact lane position are outside the current scope.
- A clear event with an unknown or already-empty vehicle type is clamped at zero; the system never creates a negative queue.
- Out-of-order events are ignored per `vehicle_id` using `sequence_no`. Duplicate `event_id` values are idempotently ignored.
- An emergency arrival wins over MANUAL mode, but a manual operator command is last-write-wins when no emergency is active. Manual mode expires after the configured duration and returns to AUTOMATIC.
- The current simulated controller automatically ACKs AUTOMATIC/EMERGENCY stages. A real PLC adapter would replace that behavior and report actual hardware status.
- The current application assumes a single Node process for the in-process lock. Horizontal scaling requires database row locks or a distributed lock.
- MySQL credentials must be supplied through deployment secrets. They must never be placed in React code or committed to Git.

## 5. Implementation Status & Next Steps

### Completed

- React + Vite operator console with polling updates.
- Express REST API and framework-independent domain engine.
- Dynamic junction creation and junction switching.
- Idempotent telemetry ingestion, sequence validation, queue clamping, and audit history.
- Automatic scheduling, emergency preemption, manual override, manual expiry, and controller simulation.
- Desired-versus-actual signal display and visible YELLOW/ALL_RED transition stages.
- Per-junction concurrency lock and concurrent stress-test action.
- MySQL schema and persistence path for junctions, telemetry, and audit logs.
- Vehicle-by-road queue breakdown and entry register table.
- Frontend deployment configuration through `VITE_API_URL`.

### Partially implemented

- The controller adapter is simulated rather than connected to a physical PLC.
- The frontend is deployed separately from the API; it needs a public backend URL in `VITE_API_URL` before the hosted UI can operate.
- MySQL persistence is implemented, but production backups, migrations, connection pooling limits, and monitoring still need operational configuration.

### Next steps

1. Deploy the Express API and MySQL database to a public/private cloud environment.
2. Set `VITE_API_URL` in the frontend deployment and verify `/api/health` reports `persistence: mysql`.
3. Add database transactions/row locks and an outbox for multi-instance production deployment.
4. Add authentication, operator roles, command approvals, HTTPS-only access, and rate limiting.
5. Replace the simulated controller with a real PLC/MQTT adapter and add hardware-in-the-loop tests.
6. Add SSE/WebSocket updates, richer vehicle identity tracking, and automated recovery alerts.

## 6. AI / Tool Usage

OpenAI Codex was used as a coding assistant for this project. It helped inspect the existing workspace, explain runtime errors, implement and refactor React/Express components, add the domain safety logic, update MySQL persistence, write tests, and run build/test verification.

The local terminal was used for npm commands, Node syntax checks, MySQL schema creation, API health checks, and Vercel deployment. Vercel CLI was used to create the frontend deployment. No AI-generated code should be treated as a replacement for safety review, PLC validation, penetration testing, or factory commissioning.

## Implementation & Architecture Summary

### Technology stack

- **Frontend:** React 18, Vite, Lucide icons, responsive operator console.
- **Backend:** Node.js with Express REST API.
- **Database:** MySQL 8 with junction state, telemetry event, and immutable audit tables.
- **Controller adapter:** Express simulation endpoint for ACK, NACK, OFFLINE, and delayed responses.
- **Testing:** Node's framework-free test runner for domain safety and telemetry behavior.

### Request and state flow

```text
Operator console / telemetry client
              ↓
        Express REST API
              ↓
   Per-junction serialized command lane
              ↓
 Framework-independent domain engine
              ↓
 Desired signal state + transition metadata
              ↓
 Controller adapter / PLC integration point
              ↓
 Actual signal state + audit record
              ↓
             MySQL
```

Clients submit intents such as `MANUAL_GREEN_REQUEST` or telemetry events. They cannot write raw GREEN, YELLOW, or RED values. The domain engine validates every transition, updates queues safely, selects the next phase, and records the resulting state. The frontend polls the API and displays both desired and actual signals so controller divergence is visible.

### Safety and reliability summary

- Crossing green phases are rejected.
- Every phase change uses YELLOW for 5 seconds and ALL_RED for 2 seconds.
- Queue values are clamped at zero.
- Duplicate event IDs are ignored and stale vehicle sequence numbers are not applied.
- Per-junction locks protect rapid telemetry, manual commands, emergency events, scheduler ticks, and controller responses from races.
- MySQL persists state and transition timestamps so a restart can resume a mid-transition safely.
- NACK and OFFLINE controller responses force a safe fail state.

### Current deployment state

The frontend has a Vercel deployment, but the public console requires a publicly deployed Express API and MySQL database. Set `VITE_API_URL` in Vercel to the deployed API URL; keep MySQL credentials only in backend deployment secrets. The local API health endpoint is `http://localhost:4000/api/health` and should report `persistence: mysql` when MySQL mode is active.
