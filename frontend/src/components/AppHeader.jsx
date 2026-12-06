import { Command, Radio } from 'lucide-react';

export function AppHeader({ isRefreshing }) {
  return <header className="app-header"><div className="brand"><div className="logo"><Command size={21} /></div><div><b>INTERLOCK</b><small>FACTORY LOGISTICS CONTROL</small></div></div><div className="header-right"><span className="live"><i />{isRefreshing ? 'SYNCING' : 'LIVE MONITORING'}</span><span className="clock">{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span><Radio className="header-radio" size={17} /></div></header>;
}
