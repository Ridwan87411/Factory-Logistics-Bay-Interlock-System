import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Radio, WifiOff } from 'lucide-react';
import './styles.css';
import {
  createJunction,
  getHistory,
  getJunction,
  getJunctions,
  sendCommand,
  sendControllerAck,
  sendTelemetry,
} from './api';
import { AppHeader } from './components/AppHeader';
import { AuditPanel } from './components/AuditPanel';
import { ControlPanel } from './components/ControlPanel';
import { IntersectionMap } from './components/IntersectionMap';
import { JunctionManagement } from './components/JunctionManagement';
import { JunctionSelector } from './components/JunctionSelector';
import { QueuePanel } from './components/QueuePanel';

function App() {
  const [junctions, setJunctions] = useState([]);
  const [selectedId, setSelectedId] = useState('junction-a');
  const [junction, setJunction] = useState(null);
  const [history, setHistory] = useState([]);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [showCreate, setShowCreate] = useState(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const available = await getJunctions();
      setJunctions(available);
      const activeId = available.some(item => item.id === selectedId)
        ? selectedId
        : available[0]?.id;

      if (!activeId) return;
      if (activeId !== selectedId) setSelectedId(activeId);

      const [activeJunction, audit] = await Promise.all([
        getJunction(activeId),
        getHistory(activeId, { event_type: filter }),
      ]);

      setJunction(activeJunction);
      setHistory(audit);
      setError('');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setRefreshing(false);
    }
  }, [filter, selectedId]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 1000);
    return () => clearInterval(timer);
  }, [refresh]);

  const run = async action => {
    setBusy(true);
    try {
      await action();
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const handleStress = () => run(() => Promise.all([
    sendTelemetry({
      event_id: crypto.randomUUID(),
      junction_id: selectedId,
      vehicle_id: `stress-truck-${Date.now()}`,
      vehicle_type: 'TRUCK',
      direction: 'NORTH',
      event_type: 'VEHICLE_ARRIVED',
      sequence_no: 1,
      timestamp: new Date().toISOString(),
    }),
    sendTelemetry({
      event_id: crypto.randomUUID(),
      junction_id: selectedId,
      vehicle_id: `stress-emergency-${Date.now()}`,
      vehicle_type: 'EMERGENCY',
      direction: 'EAST',
      event_type: 'VEHICLE_ARRIVED',
      sequence_no: 1,
      timestamp: new Date().toISOString(),
    }),
    sendCommand(selectedId, {
      command: 'MANUAL_GREEN_REQUEST',
      direction: 'SOUTH',
    }),
    sendControllerAck({ junction_id: selectedId, status: 'ACK' }),
  ]));

  const filteredHistory = useMemo(() => history.filter(item => {
    if (!filter) return true;
    return [item.eventType, item.direction, item.mode]
      .some(value => value?.toLowerCase().includes(filter.toLowerCase()));
  }), [filter, history]);

  if (!junction) {
    return <div className="loading"><Radio /> Connecting to Bay Interlock API...</div>;
  }

  return <div className="app">
    <AppHeader isRefreshing={refreshing} />

    {error && <div className="error">
      <WifiOff size={17} />
      <span>{error}</span>
      <button onClick={() => setError('')}>Dismiss</button>
    </div>}

    <main>
      <section className="topline">
        <div>
          <p className="eyebrow">OPERATOR CONSOLE / NETWORK OVERVIEW</p>
          <h1>Bay Interlock <em>System</em></h1>
        </div>
        <JunctionSelector
          junctions={junctions}
          selected={selectedId}
          onChange={setSelectedId}
          onRefresh={refresh}
          onCreate={() => setShowCreate(true)}
        />
      </section>

      <div className="grid">
        <IntersectionMap junction={junction} />
        <QueuePanel junction={junction} />
      </div>

      <div className="lower-grid">
        <ControlPanel
          junction={junction}
          busy={busy}
          onTelemetry={event => run(() => sendTelemetry(event))}
          onCommand={command => run(() => sendCommand(selectedId, command))}
          onController={payload => run(() => sendControllerAck(payload))}
          onStress={handleStress}
        />
        <AuditPanel
          history={filteredHistory}
          filter={filter}
          onFilter={setFilter}
        />
      </div>
    </main>

    <footer>
      <span>INTERLOCK CORE v1.0 · SAFE STATE MACHINE</span>
      <span>Polling every 1s · MySQL persistence ready</span>
    </footer>

    {showCreate && <JunctionManagement
      busy={busy}
      onClose={() => setShowCreate(false)}
      onSubmit={payload => run(async () => {
        const created = await createJunction(payload);
        setShowCreate(false);
        setSelectedId(created.id);
      })}
    />}
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
