export function ModeBadge({ mode }) { return <span className={`mode ${mode.toLowerCase()}`}><i />{mode.replace('_', ' ')}</span>; }
