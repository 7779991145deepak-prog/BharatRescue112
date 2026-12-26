# Bharat Rescue 112

Full-stack emergency response portal built with **React.js, Node.js, Express.js, MySQL, HTML, CSS, and JavaScript**.

## Tech Stack
- **Frontend:** React.js, HTML5, CSS3, JavaScript (ES Modules, native `fetch`)
- **Backend:** Node.js, Express.js (REST API, `crypto.scrypt` password hashing, `HttpOnly` session cookies)
- **Database:** MySQL (`mysql2` connection pool)

## Project Structure
```text
BharatRescue112/
├── index.html
├── vite.config.js          # Dev server + /api proxy to Express (port 5000)
├── src/
│   ├── App.jsx             # Session check + Auth / Dashboard switch
│   ├── App.css
│   ├── index.css
│   ├── utils/api.js        # fetch API client for Express endpoints
│   └── components/
│       ├── AuthPage.jsx    # Login & Register via email/password
│       ├── Dashboard.jsx   # Helplines, SOS demo, MySQL incident reports
│       └── Icons.jsx
└── server/
    ├── server.js           # Express API + static serving for production
    ├── db.js               # MySQL pool & automatic table creation
    ├── auth.js             # scrypt hashing, token & cookie helpers
    ├── env.js              # .env file loader (zero extra dependencies)
    ├── schema.sql          # SQL schema for users, sessions, incidents
    └── .env.example        # Copy to server/.env with MySQL credentials
```

## Setup

### 1. Configure MySQL
1. Make sure **MySQL Server 8.0** is running.
2. Copy `server/.env.example` to `server/.env` and fill in your MySQL username and password:
   ```env
   PORT=5000
   DB_HOST=127.0.0.1
   DB_PORT=3306
   DB_USER=root
   DB_PASSWORD=your_mysql_password
   DB_NAME=bharat_rescue_112
   CLIENT_ORIGIN=http://localhost:5173
   ```
3. (Optional) Run the schema manually — the Express server also creates the database and tables automatically on startup:
   ```bash
   mysql -u root -p < server/schema.sql
   ```

### 2. Install Dependencies
```bash
npm install
npm --prefix server install
```

### 3. Run in Development
Start the **Node.js + Express.js** backend in one terminal:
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
Express serves both the REST API (`/api/*`) and the built React app from `dist/` on `http://localhost:5000`.

## API Endpoints
| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Check Express & MySQL connection |
| `POST` | `/api/auth/register` | Register a new user (email + new password) |
| `POST` | `/api/auth/login` | Authenticate user and set `HttpOnly` session cookie |
| `POST` | `/api/auth/logout` | Delete session and clear cookie |
| `GET` | `/api/auth/me` | Return currently signed-in user |
| `GET` | `/api/incidents` | List incident reports for the signed-in user |
| `POST` | `/api/incidents` | Create a new incident report in MySQL |
| `DELETE` | `/api/incidents/:id` | Delete an incident report owned by the user |
