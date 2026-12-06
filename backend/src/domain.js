export const DIRECTIONS = ['NORTH', 'SOUTH', 'EAST', 'WEST'];
export const MODES = ['AUTOMATIC', 'MANUAL', 'EMERGENCY', 'DEGRADED', 'FAIL_SAFE'];
export const PRIORITY = { EMPLOYEE_VEHICLE: 1, FORKLIFT: 2, TRUCK: 4, EMERGENCY: 20 };
export const VEHICLE_TYPES = Object.keys(PRIORITY);
const opposite = { NORTH: 'SOUTH', SOUTH: 'NORTH', EAST: 'WEST', WEST: 'EAST' };

export const emptySignals = () => Object.fromEntries(DIRECTIONS.map(d => [d, 'RED']));
export const createJunctionState = (id, name = id) => ({
  id, name, mode: 'AUTOMATIC', activeDirection: 'NORTH', desiredSignals: { ...emptySignals(), NORTH: 'GREEN' },
  actualSignals: { ...emptySignals(), NORTH: 'GREEN' }, queues: Object.fromEntries(DIRECTIONS.map(d => [d, 0])),
  vehicleCounts: Object.fromEntries(DIRECTIONS.map(d => [d, Object.fromEntries(VEHICLE_TYPES.map(type => [type, 0]))])),
  waits: Object.fromEntries(DIRECTIONS.map(d => [d, 0])), lastSequences: {}, controllerStatus: 'ONLINE',
  transition: null, manualExpiresAt: null, version: 0, updatedAt: new Date().toISOString()
});

export function assertSafeSignals(signals) {
  const green = DIRECTIONS.filter(d => signals[d] === 'GREEN');
  if (green.some(d => ['EAST', 'WEST'].includes(d)) && green.some(d => ['NORTH', 'SOUTH'].includes(d))) throw new Error('SAFETY_VIOLATION: crossing greens');
}

export function scoreDirection(state, direction) {
  // Deterministic score: queue pressure + highest vehicle priority + wait time + starvation protection.
  const counts = state.vehicleCounts?.[direction] || {};
  const highestPriority = Math.max(0, ...VEHICLE_TYPES.filter(type => counts[type] > 0).map(type => PRIORITY[type]));
  const waitSeconds = state.waits[direction] || 0;
  const starvationBonus = waitSeconds >= 60 ? 25 : 0;
  return (state.queues[direction] * 10) + (highestPriority * 3) + (waitSeconds / 10) + starvationBonus;
}

function allRed() { return emptySignals(); }
function phaseFor(direction) { return { [direction]: 'GREEN', [opposite[direction]]: 'GREEN' }; }
function yellowFor(direction) { return { ...allRed(), [direction]: 'YELLOW', [opposite[direction]]: 'YELLOW' }; }

export function requestDirection(state, direction, { mode = state.mode, emergency = false } = {}) {
  if (!DIRECTIONS.includes(direction)) throw new Error('INVALID_DIRECTION');
  if (state.transition) return { ...state, mode: emergency ? 'EMERGENCY' : mode, transition: { ...state.transition, requestedDirection: direction, emergency } };
  const target = phaseFor(direction);
  assertSafeSignals(target);
  if (state.activeDirection === direction && state.desiredSignals[direction] === 'GREEN') return emergency ? { ...state, mode: 'EMERGENCY' } : state;
  const now = Date.now();
  return { ...state, mode, desiredSignals: yellowFor(state.activeDirection),
    transition: { from: state.activeDirection, to: direction, stage: 'YELLOW', stageStartedAt: now, requestedDirection: direction, emergency },
    updatedAt: new Date().toISOString() };
}

export function tickTransition(state, now = Date.now()) {
  if (!state.transition) return state;
  const t = state.transition; const elapsed = now - t.stageStartedAt;
  if (t.stage === 'YELLOW' && elapsed >= 5000) return { ...state, desiredSignals: allRed(), transition: { ...t, stage: 'ALL_RED', stageStartedAt: now } };
  if (t.stage === 'ALL_RED' && elapsed >= 2000) return { ...state, activeDirection: t.to, desiredSignals: phaseFor(t.to), transition: null, updatedAt: new Date().toISOString() };
  return state;
}

export function ingestTelemetry(state, event) {
  const direction = event.direction;
  if (!DIRECTIONS.includes(direction)) throw new Error('INVALID_DIRECTION');
  const previous = state.lastSequences[event.vehicle_id] ?? -1;
  if (event.sequence_no <= previous) return { state, accepted: false, reason: 'OUT_OF_ORDER' };
  const delta = event.event_type === 'VEHICLE_ARRIVED' ? 1 : -1;
  const queue = Math.max(0, state.queues[direction] + delta);
  const vehicleCounts = Object.fromEntries(DIRECTIONS.map(item => [item, { ...(state.vehicleCounts?.[item] || Object.fromEntries(VEHICLE_TYPES.map(type => [type, 0]))) }]));
  const typeCount = Math.max(0, (vehicleCounts[direction][event.vehicle_type] || 0) + delta);
  vehicleCounts[direction][event.vehicle_type] = typeCount;
  return { state: { ...state, queues: { ...state.queues, [direction]: queue }, vehicleCounts, lastSequences: { ...state.lastSequences, [event.vehicle_id]: event.sequence_no }, waits: { ...state.waits, [direction]: delta > 0 ? (state.waits[direction] || 0) : 0 }, updatedAt: new Date().toISOString() }, accepted: true };
}
