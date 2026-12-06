const JSON_HEADERS = { 'Content-Type': 'application/json' };
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

export async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, { headers: JSON_HEADERS, ...options });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}

export const getJunctions = () => request('/api/junctions');
export const getJunction = id => request(`/api/junctions/${id}`);
export const getHistory = (id, filters = {}) => {
  const query = new URLSearchParams(Object.fromEntries(Object.entries(filters).filter(([, value]) => value)));
  return request(`/api/junctions/${id}/history${query.toString() ? `?${query}` : ''}`);
};
export const sendCommand = (id, command) => request(`/api/junctions/${id}/commands`, { method: 'POST', body: JSON.stringify(command) });
export const sendTelemetry = event => request('/api/telemetry/events', { method: 'POST', body: JSON.stringify(event) });
export const sendControllerAck = payload => request('/api/controller/ack', { method: 'POST', body: JSON.stringify(payload) });
export const createJunction = payload => request('/api/junctions', { method: 'POST', body: JSON.stringify(payload) });
