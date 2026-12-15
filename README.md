# LinkForge

A Next.js URL shortener and dynamic QR-code platform. Built with Next.js App Router, TypeScript, Tailwind CSS, Prisma and PostgreSQL.

## Features
- Create short URLs with generated or custom codes
- Dynamic redirects with click recording
- Dynamic QR codes for each short link
- Download QR codes as PNG or SVG
- Customize QR foreground/background colours
- Edit destinations, pause/activate, expire and delete links
- Search links and view click counts
- Basic seven-day click chart
- QR scan attribution: generated QR codes include `?src=qr`, so scans are counted separately from ordinary link clicks

## Requirements
- Node.js 20.9+
- PostgreSQL database
- npm

## Setup
1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and set `DATABASE_URL`.
3. Set `NEXT_PUBLIC_APP_URL` to your public app origin. Locally use `http://localhost:3000`; in production use your deployed domain, without a trailing slash.
4. Create database tables and generate Prisma Client:
   ```bash
   npx prisma db push
   npx prisma generate
   ```
5. Start:
   ```bash
   npm run dev
   ```

Open http://localhost:3000.

## Deploy
Deploy to Vercel or another Node-compatible host. Configure `DATABASE_URL` and `NEXT_PUBLIC_APP_URL` in the hosting environment. Run `npx prisma db push` against the production database before first use, or use Prisma migrations for a production migration workflow.

## API
- `GET /api/links` — list recent links and click totals
- `POST /api/links` — create a link; JSON: `{ "url": "https://example.com", "title": "Campaign", "customCode": "summer", "expiresAt": "" }`
- `PATCH /api/links/:id` — update `{ "url": "...", "title": "...", "isActive": true, "expiresAt": "" }`
- `DELETE /api/links/:id` — delete a link and its click history
- `GET /api/links/:id/qr?format=png|svg&fg=%23111111&bg=%23ffffff` — download QR
- `GET /api/analytics` — aggregate click totals and recent daily counts
- `GET /:code` — record a click and redirect

## Production hardening before public launch
This starter is a functional single-workspace MVP, not a multi-tenant SaaS yet. Before accepting public users, add authentication and per-user authorization, API rate limiting, bot filtering, abuse reporting/blocklists, safe redirect review, privacy disclosures/retention controls, and proper Prisma migrations. Add country-level analytics through a trusted edge/geolocation provider; this starter intentionally does not guess a visitor's country.
