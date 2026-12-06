# Backend responsibilities

The current backend keeps the Express transport entrypoint in `server.js`, while the folders below describe the domain boundaries used by the system:

- `junctions/` — junction configuration and state endpoints.
- `telemetry/` — vehicle arrival/clearance validation and ingestion.
- `commands/` — manual operator intents and arbitration.
- `controller/` — simulated PLC/controller ACK, NACK, OFFLINE, and delayed ACK.
- `audit/` — immutable operational history.
- `domain/state-machine/` — framework-free signal state transitions.
- `domain/scheduler/` — transition ticks and future scoring policy.
- `domain/safety-rules/` — invariant validation.
- `domain/transition-engine/` — non-blocking clearance timing.
- `persistence/` — MySQL and in-memory store adapters.

`domain.js` and `store.js` are the currently active consolidated implementations. They can be split into these folders without changing the API contract; the boundaries are documented here so future changes do not mix HTTP, persistence, and safety logic.
