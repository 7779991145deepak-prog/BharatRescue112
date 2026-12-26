-- Run this script in MySQL Workbench or the mysql CLI:
--   mysql -u root -p < server/schema.sql

CREATE DATABASE IF NOT EXISTS bharat_rescue_112
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE bharat_rescue_112;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sessions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sessions_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS incidents (
  id INT AUTO_INCREMENT PRIMARY KEY,
  report_code VARCHAR(24) NOT NULL UNIQUE,
  user_id INT NOT NULL,
  category VARCHAR(80) NOT NULL,
  location VARCHAR(255) NOT NULL,
  details TEXT NOT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'Received',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_incidents_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE
);
