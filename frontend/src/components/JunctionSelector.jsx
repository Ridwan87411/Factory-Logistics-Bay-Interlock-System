import { Plus, RefreshCw } from 'lucide-react';

export function JunctionSelector({ junctions, selected, onChange, onRefresh, onCreate }) {
  return <div className="junction-tools"><div className="junction-picker"><label>ACTIVE JUNCTION</label><select value={selected} onChange={event => onChange(event.target.value)}>{junctions.map(junction => <option key={junction.id} value={junction.id}>{junction.name}</option>)}</select><button className="icon-btn" onClick={onRefresh} title="Refresh junction"><RefreshCw size={17} /></button></div><button className="outline-button" onClick={onCreate}><Plus size={15} /> New junction</button></div>;
}
