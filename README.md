# Enersave — Energy & Water Monitoring System

A starter full-stack project using HTML, CSS, JavaScript, Node.js, Express, MySQL and Chart.js.

## 1. Requirements
- Node.js (LTS)
- MySQL Server and MySQL Workbench (or another MySQL client)
- VS Code

## 2. Database setup
1. Start MySQL.
2. Open `database/schema.sql` in MySQL Workbench.
3. Execute the complete script. It creates the `enersave` database and demo building/unit/meters.

## 3. Install and configure
Open this project folder in VS Code, then in its terminal:

```bash
npm install
```

Copy `.env.example` to `.env` and update the MySQL password and JWT secret:

```env
PORT=3000
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=enersave
JWT_SECRET=use_a_long_random_secret_here
```

## 4. Run
```bash
npm run dev
```
Or:
```bash
npm start
```
Open http://localhost:3000

## 5. First login / role setup
1. Register a user from the website. New users are Residents.
2. To test manager features, promote your own account in MySQL Workbench:

```sql
USE enersave;
UPDATE users SET role='admin' WHERE email='your-email@example.com';
```

3. Log out and log in again so the new role is included in the JWT.

Never expose admin registration publicly. Role changes should be performed only by a trusted administrator.

## 6. Demo workflow
- Login as admin.
- Open Add Reading and enter cumulative meter values for `ELEC-A101` and `WATER-A101`.
- Open Dashboard to see totals and charts.
- Create a threshold using the API (example below).
- Create a saving target from Saving Targets.
- View Alerts and export the report as CSV.

Set a threshold with Postman:
`POST http://localhost:3000/api/thresholds`

Headers:
`Authorization: Bearer YOUR_TOKEN`
`Content-Type: application/json`

Body:
```json
{"meter_id":1,"limit_value":100,"period_type":"daily"}
```

## 7. Main API endpoints
- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me`
- `GET /api/dashboard`
- `GET /api/meters`
- `POST /api/readings`
- `POST /api/readings/import` (JSON rows; see below)
- `GET /api/usage?period=day|week|month`
- `POST /api/thresholds`
- `GET /api/alerts`
- `PATCH /api/alerts/:id/resolve`
- `POST /api/buildings`
- `POST /api/units`
- `POST /api/meters`
- `POST /api/targets`
- `GET /api/targets`
- `GET /api/reports/readings`

CSV import endpoint accepts JSON in this shape after parsing the CSV in a client or script:
```json
{"rows":[
  {"meter_id":1,"reading_value":125.5,"reading_date":"2026-12-01"},
  {"meter_id":2,"reading_value":42,"reading_date":"2026-12-01"}
]}
```

## 8. Important implementation notes
- Meter values are treated as cumulative readings. Usage for a period should be calculated by subtracting consecutive readings. The initial dashboard cards currently show the sum of stored meter readings as a simple overview, not a billing-grade consumption calculation.
- The current threshold check compares the latest increase against the configured limit. For production, calculate daily/weekly/monthly usage over the configured period.
- The report CSV export runs in the browser.
- The project is a working academic MVP foundation. Add validation, pagination, per-resident data access rules, audit logs, and deployment security before real-world use.
