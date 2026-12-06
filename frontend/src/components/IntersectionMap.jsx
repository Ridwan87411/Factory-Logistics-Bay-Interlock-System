import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, ShieldCheck } from 'lucide-react';
import { DIRECTIONS, SIGNAL_COLORS } from '../constants';
import { ModeBadge } from './ModeBadge';

const ARROWS = { NORTH: ArrowUp, EAST: ArrowRight, SOUTH: ArrowDown, WEST: ArrowLeft };
function Signal({ actual, desired }) { const diverged = actual !== desired; return <div className="signal-pair"><span className="signal-light" style={{ background: SIGNAL_COLORS[actual], boxShadow: actual !== 'RED' ? `0 0 18px ${SIGNAL_COLORS[actual]}` : 'none' }} /><span className="signal-state">{actual}</span>{diverged && <span className="desired-state">requested {desired}</span>}</div>; }

export function IntersectionMap({ junction }) {
  return <section className="panel intersection"><div className="panel-head"><div><span className="kicker">JUNCTION MAP</span><h2>{junction.name}</h2></div><ModeBadge mode={junction.mode} /><span className={`controller ${junction.controllerStatus.toLowerCase()}`}><i />{junction.controllerStatus}</span></div><div className="map"><div className="road vertical" /><div className="road horizontal" /><div className="cross" />{DIRECTIONS.map(direction => { const Icon = ARROWS[direction]; return <div className={`compass ${direction.toLowerCase()}`} key={direction}><Icon /><span>{direction}</span><Signal actual={junction.actualSignals[direction]} desired={junction.desiredSignals[direction]} /></div>; })}<div className="map-center"><ShieldCheck size={23} /><small>{junction.transition ? junction.transition.stage.replace('_', ' ') : 'CLEAR'}</small></div></div><div className="map-legend"><span><i className="dot actual" />ACTUAL SIGNAL</span><span><i className="dot desired" />DESIRED SIGNAL</span><span className="safe"><Check size={14} />SAFETY INTERLOCK ACTIVE</span></div></section>;
}
