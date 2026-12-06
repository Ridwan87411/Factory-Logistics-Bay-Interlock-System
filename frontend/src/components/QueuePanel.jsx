import { Activity, MapPin, Zap } from 'lucide-react';
import { DIRECTIONS, VEHICLE_PRIORITY } from '../constants';

const ARROWS = { NORTH: '↑', SOUTH: '↓', EAST: '→', WEST: '←' };
const vehicleLabel = type => type.replaceAll('_', ' ');

export function QueuePanel({ junction }) {
  const schedulerPaused = junction.mode !== 'AUTOMATIC';
  const controllerWaiting = junction.controllerStatus !== 'ONLINE';
  const signalDiverged = Object.keys(junction.desiredSignals).some(direction => junction.desiredSignals[direction] !== junction.actualSignals[direction]);
  const vehicleRows = DIRECTIONS.flatMap(direction => Object.entries(junction.vehicleCounts?.[direction] || {})
    .filter(([, count]) => count > 0)
    .map(([type, count]) => ({ direction, type, count })));

  return <aside className="panel queue">
    <div className="panel-head"><div><span className="kicker">TRAFFIC LOAD</span><h2>Queue status</h2><p className="panel-subtitle">Vehicles currently waiting to cross</p></div><Activity size={18} className="muted" /></div>
    {DIRECTIONS.map(direction => {
      const recordedVehicles = Object.entries(junction.vehicleCounts?.[direction] || {}).filter(([, count]) => count > 0);
      const vehicles = recordedVehicles.length || junction.queues[direction] === 0 ? recordedVehicles : [['TYPE_NOT_RECORDED', junction.queues[direction]]];
      return <div className="queue-group" key={direction}>
        <div className="queue-row">
          <div className="dir"><span className={`arrow ${junction.activeDirection === direction ? 'active' : ''}`}>{ARROWS[direction]}</span><b>{direction}</b></div>
          <div className="bar"><i style={{ width: `${Math.min(100, junction.queues[direction] * 12 + 4)}%` }} /></div>
          <strong>{junction.queues[direction]}</strong><small>WAITING</small>
        </div>
        <div className="vehicle-list">
          {vehicles.length ? vehicles.map(([type, count]) => <span className={`vehicle-chip ${type === 'TYPE_NOT_RECORDED' ? 'unclassified' : ''}`} key={type}><b>{count}</b> {type === 'TYPE_NOT_RECORDED' ? 'TYPE NOT RECORDED' : vehicleLabel(type)}</span>) : <span className="no-vehicles">No vehicles waiting</span>}
        </div>
      </div>;
    })}

    <section className="entry-table-section">
      <div className="subsection-heading"><div><span className="kicker">ENTRY REGISTER</span><h3>Vehicles by road</h3></div><MapPin size={16} className="muted" /></div>
      {vehicleRows.length ? <div className="entry-table-wrap"><table className="entry-table"><thead><tr><th>Entry road</th><th>Vehicle</th><th>Waiting</th><th>Priority</th></tr></thead><tbody>{vehicleRows.map(row => <tr key={`${row.direction}-${row.type}`}><td><span className="table-direction">{ARROWS[row.direction]} {row.direction}</span></td><td>{vehicleLabel(row.type)}</td><td><b>{row.count}</b></td><td><span className="priority-badge">P{VEHICLE_PRIORITY[row.type] || '—'}</span></td></tr>)}</tbody></table></div> : <p className="table-empty">No typed vehicle entries yet. Add a vehicle from Operator Actions.</p>}
    </section>

    <div className="priority"><Zap size={16} /><div><b>Vehicle priority order</b><small>Emergency vehicles are served first.</small><div className="priority-list">{Object.entries(VEHICLE_PRIORITY).map(([type, rank]) => <span key={type}><strong>{rank}</strong> {vehicleLabel(type)}</span>)}</div></div></div>
    <div className={`queue-explanation ${schedulerPaused || controllerWaiting ? 'warning' : ''}`}>
      <b>{schedulerPaused ? `${junction.mode} mode is active` : 'Automatic scheduler is active'}</b>
      <small>{schedulerPaused ? 'Queue counts update, but lights wait for the active command or emergency sequence.' : signalDiverged ? 'Automatic mode is applying the safe transition. Yellow lasts 5 seconds, then all-red lasts 2 seconds.' : controllerWaiting ? 'The controller is offline, so the system is holding a safe state.' : 'Automatic mode selects by queue size, vehicle priority, wait time, and starvation protection.'}</small>
    </div>
  </aside>;
}
