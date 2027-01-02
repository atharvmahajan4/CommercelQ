# CommerceIQ

**E-commerce business intelligence | Analytics · SQL · Data engineering**

CommerceIQ turns sales and inventory datasets into a browsable analytics workspace for revenue, margins, returns and stock decisions.

[Hosted application](https://commerceiq-launch.onrender.com/) · [Hosted architecture](#hosted-app) · [Local MySQL edition](#original-local-mysql-edition) · [Testing](#testing)

## Engineering highlights

- CSV/XLSX ingestion with preview, validation and dataset version history.
- Interactive KPI, category, region, return and stock analysis.
- Local K-means product segmentation using standardized revenue and margin features.
- Read-only SQL explorer with bounded execution, pagination and isolated dataset copies.
- Separate hosted PostgreSQL-backed workspace and local Docker/MySQL edition.

**Stack:** Python · FastAPI · PostgreSQL · SQLite · MySQL · JavaScript · Docker

**Review note:** Public sample analytics use synthetic data. Hosted login, real import persistence and database configuration are environment-dependent.

[Open CommerceIQ](https://commerceiq-launch.onrender.com/) · Hosted on Render Free in Singapore. Opening after inactivity may take a minute.

Sign in or create a username and password to access your own cloud workspace. Choose Explore demo only if you want to browse 30,000 synthetic orders from India. Import a CSV or a plain-value Excel workbook (.xlsx, choose worksheet by number, 4 MB maximum) using the template headers. The overview identifies losses, returns and stock gaps. A local three-cluster K-means model groups eligible products by standardized log revenue and gross margin (floored at −100%). It does not send sales to an external AI service. Pick a metric, compare regions and categories, inspect points, find repeat buyers, track returns and identify stock shortages. Search, sort and export results. Date shortcuts end at the newest order. Print shows the current table page.

### Hosted app

The FastAPI app serves the dashboard and an isolated, read-only SQLite explorer. Queries run on a temporary copy of the selected dataset, with a time limit and 500-row batches. Try this query in SQL explorer.

```sql
SELECT state, COUNT(DISTINCT order_id) AS orders,
       ROUND(SUM(revenue), 2) AS net_revenue
FROM sales WHERE status = 'Delivered'
GROUP BY state ORDER BY net_revenue DESC;
```

With no DATABASE_URL the portal only offers public sample analytics. Set a private PostgreSQL DATABASE_URL on the server to enable user accounts and per-account cloud imports. Optional GOOGLE_CLIENT_ID enables Google Identity Services for an authorized origin. Google identities and username accounts are separate. Keep all passwords and connection strings out of the repository. Use pseudonymous IDs and avoid sensitive customer information.

- Python 3.12 · `pip install -r portal.txt`
- Start via `uvicorn portal:app --host 0.0.0.0 --port 8000` behind HTTPS.
- Local tests only, with DATABASE_URL unset, install httpx then run `LOCAL_TEST=1 python check_portal.py` in a scratch copy. This creates test.db. Never enable LOCAL_TEST on a hosted service.
- Use Import CSV for templates and backups. Append only adds new keys. Merge replaces whole matching orders or product and warehouse pairs. Replace overwrites one dataset. History retains five preceding versions of both datasets. Password users can generate a single-use recovery key after signing in. SQL saved queries are stored on this device. Sales require ISO dates, line-level net revenue and profit in INR, and a 0/1 return flag. One line per product per order. Non-delivered and returned lines carry zero revenue and profit.

## Original local MySQL edition

### CommerceIQ Live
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
Netlify Drop and GitHub Pages can host index.html only; they cannot run this Python/MySQL backend. For a live public deployment, use a backend host with MySQL, provision the schema and seed with a writer, create a separate SELECT-only account, and configure DB_HOST, DB_PORT, DB_NAME, READ_USER, READ_PASSWORD server-side. Serve the UI and API together. Before public exposure add HTTPS, authentication or strict rate limiting, connection concurrency limits, and production server/proxy. Do not publish .env or expose the database port. This local Compose binds HTTP to localhost and does not publish MySQL. Use synthetic data only. The hosted portal above uses a separate backend.

## Testing
`python -m unittest discover -s tests -p test_live.py` checks the conservative SQL guard; Node syntax and Python compilation checks were run. Docker/MySQL/browser integration must be verified locally. The guard intentionally rejects some valid SQL syntax; actual database privileges are the security boundary. Results are capped at 500 rows and SELECT execution timeout is configured to 5 seconds. The query explorer supports SELECT and CTE, not writes, procedures or DDL.

