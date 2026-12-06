import { Activity } from 'lucide-react';

function displayEventType(eventType) {
  const labels = {
    TRANSITION_GREEN: 'DESIRED GREEN REQUESTED',
    TRANSITION_YELLOW: 'CLEARANCE YELLOW STARTED',
    TRANSITION_ALL_RED: 'CLEARANCE ALL-RED STARTED',
    CONTROLLER_ACK: 'ACTUAL SIGNALS ACKNOWLEDGED',
    CONTROLLER_NACK: 'CONTROLLER REJECTED SIGNAL',
    CONTROLLER_OFFLINE: 'CONTROLLER OFFLINE',
  };
  return labels[eventType] || eventType;
}

export function AuditPanel({ history, filter, onFilter }) { return <section className="panel audit"><div className="panel-head"><div><span className="kicker">IMMUTABLE RECORD</span><h2>Audit history</h2></div><input value={filter} onChange={event => onFilter(event.target.value)} placeholder="Filter events..." /></div><div className="audit-list">{history.slice(0, 12).map(item => <div className="audit-row" key={item.id}><span className="audit-icon"><Activity size={14} /></span><div><b>{displayEventType(item.eventType)}</b><small>{item.direction || 'SYSTEM'} · {item.mode || '—'}</small></div><time>{new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time></div>)}{!history.length && <p className="empty">No events match this filter.</p>}</div></section>; }
