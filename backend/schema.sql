CREATE DATABASE IF NOT EXISTS bay_interlock;
USE bay_interlock;

CREATE TABLE IF NOT EXISTS junctions (
  id VARCHAR(64) PRIMARY KEY, name VARCHAR(120) NOT NULL, mode VARCHAR(24) NOT NULL,
  active_direction VARCHAR(16) NOT NULL, desired_signals JSON NOT NULL, actual_signals JSON NOT NULL,
  queues JSON NOT NULL, vehicle_counts JSON NOT NULL, controller_status VARCHAR(24) NOT NULL, transition JSON NULL,
  manual_expires_at DATETIME NULL, version INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS telemetry_events (
  event_id VARCHAR(128) PRIMARY KEY, junction_id VARCHAR(64) NOT NULL, vehicle_id VARCHAR(128) NOT NULL,
  vehicle_type VARCHAR(32) NOT NULL, direction VARCHAR(16) NOT NULL, event_type VARCHAR(32) NOT NULL,
  sequence_no INT NOT NULL, event_timestamp DATETIME NOT NULL, received_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS audit_log (
  id BIGINT AUTO_INCREMENT PRIMARY KEY, junction_id VARCHAR(64) NOT NULL, event_type VARCHAR(64) NOT NULL,
  direction VARCHAR(16), mode VARCHAR(24), details JSON NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX (junction_id, created_at)
);
