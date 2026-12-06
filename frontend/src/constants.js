export const DIRECTIONS = ['NORTH', 'EAST', 'SOUTH', 'WEST'];
export const VEHICLE_TYPES = ['EMERGENCY', 'TRUCK', 'FORKLIFT', 'EMPLOYEE_VEHICLE'];
export const VEHICLE_PRIORITY = { EMERGENCY: 1, TRUCK: 2, FORKLIFT: 3, EMPLOYEE_VEHICLE: 4 };
export const SIGNAL_COLORS = { GREEN: '#43d17f', YELLOW: '#f2bd4b', RED: '#ef6461' };

export function makeTelemetryEvent({ junctionId, eventType, vehicleType, direction, sequenceNo = 1 }) {
  return { event_id: crypto.randomUUID(), junction_id: junctionId, vehicle_id: `sim-${Date.now()}`, vehicle_type: vehicleType, direction, event_type: eventType, sequence_no: sequenceNo, timestamp: new Date().toISOString() };
}
