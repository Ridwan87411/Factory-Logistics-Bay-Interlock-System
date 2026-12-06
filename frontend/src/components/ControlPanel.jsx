import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock3, Plus, ShieldAlert, Truck, WifiOff, XCircle, Zap } from 'lucide-react';
import { DIRECTIONS, VEHICLE_TYPES, makeTelemetryEvent } from '../constants';

function ActionCard({ number, title, description, children }) {
  return <div className="action-card"><div className="action-card-title"><span>{number}</span><div><h3>{title}</h3><p>{description}</p></div></div>{children}</div>;
}

export function ControlPanel({ junction, busy, onTelemetry, onCommand, onController, onStress }) {
  const [direction, setDirection] = useState('EAST');
  const [vehicleType, setVehicleType] = useState('TRUCK');
  const [delayMs, setDelayMs] = useState(0);

  const sendTelemetry = eventType => onTelemetry(makeTelemetryEvent({
    junctionId: junction.id, eventType, vehicleType, direction,
  }));

  return <section className="panel controls">
    <div className="panel-head controls-head"><div><span className="kicker">OPERATOR ACTIONS</span><h2>What would you like to simulate?</h2><p className="panel-subtitle">Choose an action below. The safety engine handles the signal sequence automatically.</p></div><button className="stress" disabled={busy} onClick={onStress}><Zap size={15} /> Test busy traffic</button></div>
    <div className="action-grid">
      <ActionCard number="01" title="Add or clear traffic" description="Update a queue for a vehicle entering or leaving the junction.">
        <div className="friendly-form"><label>Vehicle<select value={vehicleType} onChange={event => setVehicleType(event.target.value)}>{VEHICLE_TYPES.map(type => <option key={type} value={type}>{type.replace('_', ' ')}</option>)}</select></label><label>Direction<select value={direction} onChange={event => setDirection(event.target.value)}>{DIRECTIONS.map(item => <option key={item}>{item}</option>)}</select></label></div>
        <div className="button-row"><button disabled={busy} onClick={() => sendTelemetry('VEHICLE_ARRIVED')}><Plus size={16} /> Vehicle arrived</button><button disabled={busy} onClick={() => sendTelemetry('VEHICLE_CLEARED')}><Truck size={16} /> Vehicle cleared</button></div>
        <button disabled={busy} className="danger wide-button" onClick={() => onTelemetry(makeTelemetryEvent({ junctionId: junction.id, eventType: 'VEHICLE_ARRIVED', vehicleType: 'EMERGENCY', direction }))}><AlertTriangle size={16} /> Emergency vehicle arrived</button>
      </ActionCard>

      <ActionCard number="02" title="Request priority" description="Ask the system to give one direction priority. It will never skip the safe transition.">
        <label>Priority direction<select value={direction} onChange={event => setDirection(event.target.value)}>{DIRECTIONS.map(item => <option key={item}>{item}</option>)}</select></label>
        <button disabled={busy} className="primary-action wide-button" onClick={() => onCommand({ command: 'MANUAL_GREEN_REQUEST', direction })}><ShieldAlert size={16} /> Give {direction} priority</button>
        <button disabled={busy} className="secondary-action wide-button" onClick={() => onCommand({ command: 'RETURN_TO_AUTOMATIC' })}>Return control to automatic</button>
        <small className="hint">Use this only when an operator needs to prioritize a direction.</small>
      </ActionCard>

      <ActionCard number="03" title="Test the controller" description="Tell the simulator whether the physical controller accepted the requested signal.">
        <label>Simulated response<select value={delayMs} onChange={event => setDelayMs(event.target.value)}><option value="0">Respond immediately</option><option value="2000">Respond after 2 seconds</option><option value="5000">Respond after 5 seconds</option></select></label>
        <div className="controller-buttons"><button disabled={busy} className="ack" onClick={() => onController({ junction_id: junction.id, status: 'ACK', delayMs: Number(delayMs) })}><CheckCircle2 size={15} /> Accepted</button><button disabled={busy} className="nack" onClick={() => onController({ junction_id: junction.id, status: 'NACK', delayMs: Number(delayMs) })}><XCircle size={15} /> Rejected</button><button disabled={busy} className="offline" onClick={() => onController({ junction_id: junction.id, status: 'OFFLINE', delayMs: Number(delayMs) })}><WifiOff size={15} /> Offline</button></div>
        <small className="hint"><Clock3 size={12} /> Accepted updates the actual signal. Rejected/offline enters fail-safe.</small>
      </ActionCard>
    </div>
  </section>;
}
