# CommerceIQ Live
Existing CommerceIQ Pro UI + Python HTTP API + actual MySQL 8.4. Synthetic data is seeded on first startup. The dashboard loads database records and computes charts in the browser; the SQL workspace executes queries on MySQL. Offline preview remains available, clearly labeled. This is a local development setup, not a hardened public service.

## Windows setup
Install Docker Desktop, start it, open PowerShell in this directory:

```powershell
Copy-Item .env.example .env
notepad .env
```
Set three different strong passwords (letters/numbers are simplest for Compose). Save, then:

```powershell
docker compose up --build
```
Open http://localhost:8080. The sidebar should say MySQL connected. In SQL explorer run `SELECT COUNT(*) FROM orders;` (expected 30000). Try `SELECT category, SUM(revenue) AS revenue FROM sales GROUP BY category ORDER BY revenue DESC;`.

## Hosting
Netlify Drop and GitHub Pages can host index.html only; they cannot run this Python/MySQL backend. For a live public deployment, use a backend host with MySQL, provision the schema and seed with a writer, create a separate SELECT-only account, and configure DB_HOST, DB_PORT, DB_NAME, READ_USER, READ_PASSWORD server-side. Serve the UI and API together. Before public exposure add HTTPS, authentication or strict rate limiting, connection concurrency limits, and production server/proxy. Do not publish .env or expose the database port. This local Compose binds HTTP to localhost and does not publish MySQL. Use synthetic data only. No public deployment has been performed.

## Testing
`python -m unittest discover -s tests -p test_live.py` checks the conservative SQL guard; Node syntax and Python compilation checks were run. Docker/MySQL/browser integration must be verified locally. The guard intentionally rejects some valid SQL syntax; actual database privileges are the security boundary. Results are capped at 500 rows and SELECT execution timeout is configured to 5 seconds. The query explorer supports SELECT and CTE, not writes, procedures or DDL.
