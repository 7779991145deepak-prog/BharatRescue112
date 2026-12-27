import { MongoClient, ObjectId } from 'mongodb'

const MONGODB_URI =
  process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/bharat_rescue_112'
const MONGODB_DB_NAME = process.env.MONGODB_DB_NAME || ''

let client = null
let dbInstance = null

function resolveDbName(uri) {
  if (MONGODB_DB_NAME) return MONGODB_DB_NAME
  try {
    const parsed = new URL(uri)
    const fromPath = parsed.pathname.replace(/^\//, '').trim()
    if (fromPath) return fromPath
  } catch {
    // Fallback below
  }
  return 'bharat_rescue_112'
}

export function toObjectId(value) {
  if (value instanceof ObjectId) return value
  if (typeof value === 'string' && ObjectId.isValid(value)) {
    return new ObjectId(value)
  }
  return null
}

export async function connectDatabase() {
  if (dbInstance && client) {
    return dbInstance
  }

  const nextClient = new MongoClient(MONGODB_URI, {
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 5000,
  })

  await nextClient.connect()
  const dbName = resolveDbName(MONGODB_URI)
  const db = nextClient.db(dbName)

  await Promise.all([
    db.collection('users').createIndex({ email: 1 }, { unique: true }),
    db.collection('sessions').createIndex({ tokenHash: 1 }, { unique: true }),
    db
      .collection('sessions')
      .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db
      .collection('emergency_contacts')
      .createIndex({ userId: 1, slot: 1 }, { unique: true }),
    db.collection('sos_alerts').createIndex({ alertCode: 1 }, { unique: true }),
    db.collection('sos_alerts').createIndex({ userId: 1, createdAt: -1 }),
    db.collection('sos_notifications').createIndex({ sosAlertId: 1 }),
    db.collection('incidents').createIndex({ reportCode: 1 }, { unique: true }),
    db.collection('incidents').createIndex({ userId: 1, createdAt: -1 }),
  ])

  client = nextClient
  dbInstance = db
  return dbInstance
}

export function getDb() {
  if (!dbInstance) {
    throw new Error('MongoDB is not connected.')
  }
  return dbInstance
}

export function getCollection(name) {
  return getDb().collection(name)
}
