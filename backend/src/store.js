import mysql from 'mysql2/promise';
import { createJunctionState } from './domain.js';

export class MemoryStore {
  constructor() { this.junctions = new Map([['junction-a', createJunctionState('junction-a', 'Junction A')]]); this.events = new Set(); this.audit = []; }
  async init() {}
  async listJunctions() { return [...this.junctions.values()]; }
  async getJunction(id) { return this.junctions.get(id); }
  async saveJunction(state) { this.junctions.set(state.id, state); return state; }
  async hasEvent(id) { return this.events.has(id); }
  async saveEvent(event) { this.events.add(event.event_id); }
  async addAudit(item) { this.audit.unshift({ id: this.audit.length + 1, createdAt: new Date().toISOString(), ...item }); }
  async history(id, filters = {}) { return this.audit.filter(x => x.junctionId === id && (!filters.event_type || x.eventType === filters.event_type) && (!filters.direction || x.direction === filters.direction) && (!filters.mode || x.mode === filters.mode)); }
}

export class MySqlStore extends MemoryStore {
  constructor(config) { super(); this.pool = mysql.createPool(config); }
  async init() { await this.pool.query('SELECT 1'); try { await this.pool.query('ALTER TABLE junctions ADD COLUMN vehicle_counts JSON NOT NULL'); } catch (error) { if (!/duplicate column|already exists/i.test(error.message)) throw error; } const [rows] = await this.pool.query('SELECT * FROM junctions'); for (const row of rows) this.junctions.set(row.id, { id: row.id, name: row.name, mode: row.mode, activeDirection: row.active_direction, desiredSignals: row.desired_signals, actualSignals: row.actual_signals, queues: row.queues, vehicleCounts: row.vehicle_counts || {}, controllerStatus: row.controller_status, transition: row.transition, manualExpiresAt: row.manual_expires_at, version: row.version, waits: {}, lastSequences: {} }); if (!this.junctions.size) await this.saveJunction(createJunctionState('junction-a', 'Junction A')); }
  async saveJunction(s) { await this.pool.query('INSERT INTO junctions (id,name,mode,active_direction,desired_signals,actual_signals,queues,vehicle_counts,controller_status,transition,manual_expires_at,version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE name=VALUES(name),mode=VALUES(mode),active_direction=VALUES(active_direction),desired_signals=VALUES(desired_signals),actual_signals=VALUES(actual_signals),queues=VALUES(queues),vehicle_counts=VALUES(vehicle_counts),controller_status=VALUES(controller_status),transition=VALUES(transition),manual_expires_at=VALUES(manual_expires_at),version=version+1', [s.id,s.name,s.mode,s.activeDirection,JSON.stringify(s.desiredSignals),JSON.stringify(s.actualSignals),JSON.stringify(s.queues),JSON.stringify(s.vehicleCounts || {}),s.controllerStatus,JSON.stringify(s.transition),s.manualExpiresAt,s.version]); this.junctions.set(s.id,s); return s; }
  async hasEvent(id) { const [r] = await this.pool.query('SELECT event_id FROM telemetry_events WHERE event_id=?', [id]); return r.length > 0; }
  async saveEvent(e) { await this.pool.query('INSERT INTO telemetry_events (event_id,junction_id,vehicle_id,vehicle_type,direction,event_type,sequence_no,event_timestamp) VALUES (?,?,?,?,?,?,?,?)', [e.event_id,e.junction_id,e.vehicle_id,e.vehicle_type,e.direction,e.event_type,e.sequence_no,new Date(e.timestamp)]); }
  async addAudit(i) { await this.pool.query('INSERT INTO audit_log (junction_id,event_type,direction,mode,details) VALUES (?,?,?,?,?)', [i.junctionId,i.eventType,i.direction,i.mode,JSON.stringify(i.details)]); }
  async history(id, filters = {}) { let sql='SELECT id,junction_id AS junctionId,event_type AS eventType,direction,mode,details,created_at AS createdAt FROM audit_log WHERE junction_id=?'; const args=[id]; for(const key of ['event_type','direction','mode']) if(filters[key]) { sql += ` AND ${key}=?`; args.push(filters[key]); } sql += ' ORDER BY id DESC LIMIT 200'; const [rows] = await this.pool.query(sql,args); return rows.map(r=>({...r,details:typeof r.details==='string'?JSON.parse(r.details):r.details})); }
}
