import mysql from 'mysql2/promise'

const DATABASE_URL = process.env.DATABASE_URL || ''
const DB_NAME = process.env.DB_NAME || 'bharat_rescue_112'
const DB_SSL = String(process.env.DB_SSL || '').toLowerCase() === 'true'
const DB_SKIP_CREATE =
  String(process.env.DB_SKIP_CREATE || '').toLowerCase() === 'true'

function buildBaseConfig() {
  if (DATABASE_URL) {
    const parsed = new URL(DATABASE_URL)
    return {
      host: parsed.hostname,
      port: Number(parsed.port || 3306),
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      database: parsed.pathname.replace(/^\//, '') || DB_NAME,
      ...(DB_SSL || parsed.searchParams.get('ssl-mode') === 'REQUIRED'
        ? { ssl: { rejectUnauthorized: true } }
        : {}),
    }
  }

  return {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: DB_NAME,
    ...(DB_SSL ? { ssl: { rejectUnauthorized: true } } : {}),
  }
}

const config = buildBaseConfig()
const targetDatabase = config.database

export const pool = mysql.createPool({
  ...config,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
})

export async function initializeDatabase() {
  if (!DB_SKIP_CREATE) {
    const adminConfig = { ...config }
    delete adminConfig.database
    try {
      const adminConnection = await mysql.createConnection(adminConfig)
      try {
        const safeDbName = targetDatabase.replaceAll('`', '``')
        await adminConnection.query(
          `CREATE DATABASE IF NOT EXISTS \`${safeDbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
        )
      } finally {
        await adminConnection.end()
      }
    } catch (err) {
      // Managed cloud MySQL providers often disallow CREATE DATABASE because the DB already exists
      if (
        err.code !== 'ER_DBACCESS_DENIED_ERROR' &&
        err.code !== 'ER_SPECIFIC_ACCESS_DENIED_ERROR'
      ) {
        throw err
      }
    }
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      email VARCHAR(255) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `)

  await pool.query(`
    CREATE TABLE IF NOT EXISTS sessions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      token_hash CHAR(64) NOT NULL UNIQUE,
      expires_at DATETIME NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_sessions_user
        FOREIGN KEY (user_id) REFERENCES users(id)
        ON DELETE CASCADE
    )
  `)

  await pool.query(`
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
    )
  `)
}
