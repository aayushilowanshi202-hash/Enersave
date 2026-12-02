CREATE DATABASE IF NOT EXISTS enersave;
USE enersave;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('resident','manager','admin') NOT NULL DEFAULT 'resident',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS buildings (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  address VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS units (
  id INT AUTO_INCREMENT PRIMARY KEY,
  building_id INT NOT NULL,
  unit_name VARCHAR(80) NOT NULL,
  floor_name VARCHAR(80),
  FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS meters (
  id INT AUTO_INCREMENT PRIMARY KEY,
  unit_id INT NOT NULL,
  utility_type ENUM('electricity','water') NOT NULL,
  meter_code VARCHAR(80) NOT NULL UNIQUE,
  FOREIGN KEY (unit_id) REFERENCES units(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS readings (
  id INT AUTO_INCREMENT PRIMARY KEY,
  meter_id INT NOT NULL,
  reading_value DECIMAL(12,2) NOT NULL,
  reading_date DATE NOT NULL,
  recorded_by INT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (meter_id) REFERENCES meters(id) ON DELETE CASCADE,
  FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_reading_date (reading_date)
);

CREATE TABLE IF NOT EXISTS thresholds (
  id INT AUTO_INCREMENT PRIMARY KEY,
  meter_id INT NOT NULL UNIQUE,
  limit_value DECIMAL(12,2) NOT NULL,
  period_type ENUM('daily','weekly','monthly') DEFAULT 'daily',
  FOREIGN KEY (meter_id) REFERENCES meters(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS alerts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  meter_id INT NOT NULL,
  reading_id INT,
  message VARCHAR(255) NOT NULL,
  status ENUM('open','resolved') DEFAULT 'open',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (meter_id) REFERENCES meters(id) ON DELETE CASCADE,
  FOREIGN KEY (reading_id) REFERENCES readings(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS targets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  building_id INT NOT NULL,
  utility_type ENUM('electricity','water') NOT NULL,
  target_value DECIMAL(12,2) NOT NULL,
  period_type ENUM('monthly','yearly') DEFAULT 'monthly',
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  created_by INT,
  FOREIGN KEY (building_id) REFERENCES buildings(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

-- Demo building, unit and meters
INSERT INTO buildings (name,address)
SELECT 'Green Residency','Demo Campus'
WHERE NOT EXISTS (SELECT 1 FROM buildings WHERE name='Green Residency');

INSERT INTO units (building_id,unit_name,floor_name)
SELECT b.id,'A-101','First Floor' FROM buildings b
WHERE b.name='Green Residency'
AND NOT EXISTS (SELECT 1 FROM units WHERE unit_name='A-101' AND building_id=b.id);

INSERT INTO meters (unit_id,utility_type,meter_code)
SELECT u.id,'electricity','ELEC-A101' FROM units u
WHERE u.unit_name='A-101'
AND NOT EXISTS (SELECT 1 FROM meters WHERE meter_code='ELEC-A101');

INSERT INTO meters (unit_id,utility_type,meter_code)
SELECT u.id,'water','WATER-A101' FROM units u
WHERE u.unit_name='A-101'
AND NOT EXISTS (SELECT 1 FROM meters WHERE meter_code='WATER-A101');
