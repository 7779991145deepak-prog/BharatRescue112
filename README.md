# Bharat Rescue 112

Full-stack emergency response portal built with **React.js, Node.js, Express.js, MongoDB, HTML, CSS, and JavaScript**.

## Tech Stack
- **Frontend:** React.js, HTML5, CSS3, JavaScript (ES Modules, native `fetch`)
- **Backend:** Node.js, Express.js (REST API, `crypto.scrypt` password hashing, `HttpOnly` session cookies)
- **Database:** MongoDB (`mongodb` official Node.js driver — works with MongoDB Atlas or local MongoDB)

## Collections (`bharat_rescue_112`)
- `users` — Registered email, scrypt password hash, `setupCompleted` flag
- `sessions` — Hashed session tokens with automatic MongoDB TTL expiry
- `emergency_contacts` — 3 trusted contacts per user (`slot` 1–3)
- `sos_alerts` — Active/resolved SOS alerts with GPS coordinates & Google Maps link
- `sos_notifications` — Per-contact alert messages logged for every SOS trigger
- `incidents` — Submitted incident reports per user

## Setup

### 1. Configure MongoDB
Open `server/.env` (copied from `server/.env.example`) and set your MongoDB connection string:
```env
PORT=5000
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/bharat_rescue_112?retryWrites=true&w=majority
MONGODB_DB_NAME=bharat_rescue_112
CLIENT_ORIGIN=http://localhost:5173
```
*(Or keep `mongodb://127.0.0.1:27017/bharat_rescue_112` if running MongoDB locally.)*

### 2. Install Dependencies
```bash
npm install
npm --prefix server install
```

### 3. Run in Development
Start the **Express + MongoDB** backend in one terminal:
```bash
npm run server
```
Start the **React.js** frontend in another terminal:
```bash
npm run dev
```

### 4. Production Build (Single Server)
```bash
npm run build
npm run start
```

## API Endpoints
| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Check Express & MongoDB connection |
| `POST` | `/api/auth/register` | Register a new user (email + new password) |
| `POST` | `/api/auth/login` | Sign in and set `HttpOnly` session cookie |
| `POST` | `/api/auth/logout` | Delete session and clear cookie |
| `GET` | `/api/auth/me` | Return currently signed-in user & setup status |
| `GET` | `/api/contacts` | Get the user's 3 emergency contacts |
| `PUT` | `/api/contacts` | Save all 3 emergency contacts & mark setup complete |
| `GET` | `/api/sos` | List SOS alerts & per-contact notifications |
| `POST` | `/api/sos` | Create SOS alert with GPS/location & notify 3 contacts |
| `PATCH` | `/api/sos/:id/resolve` | Mark an active SOS alert as resolved |
| `GET` | `/api/incidents` | List incident reports for the signed-in user |
| `POST` | `/api/incidents` | Create a new incident report |
| `DELETE` | `/api/incidents/:id` | Delete an incident report owned by the user |
