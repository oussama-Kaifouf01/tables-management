# Claude Code Instructions for Ordevo/TablesManagement

## Project Overview
Restaurant table management and booking system (Ordevo) with Strapi 5 backend and React 19 frontend. Multi-tenant architecture where each user owns one restaurant.

## Key Files & Directories
- `web/backend/` - Strapi 5 CMS & REST API
- `web/frontend/` - React 19 + Vite 7 SPA
- `docs/` - Platform documentation
- Independent apps: `restaurant-admin-order-app`, `sheanswers-order-receiver-app`

## Important Guidelines

### Strapi API Access
- Use system environment variables first (`STRAPI_API_TOKEN`, `STRAPI_PUBLIC_URL`)
- Never expose secrets in outputs or logs
- For owner-scoped data, use authenticated endpoints like `/api/restaurants/me`
- For public data, use public endpoints like `/api/public/*`

### Development Commands
- Backend: `cd web/backend && npm run develop` (http://localhost:1337)
- Frontend: `cd web/frontend && npm run dev` (http://localhost:5173)
- After backend changes: `cd web/backend && npm.cmd run build`

### Security Rules
- Never print API keys, JWTs, passwords, or full .env contents
- When checking env files, show only variable names or redact values
- Delete temporary scripts that read secrets after use (unless user requests to keep them)

### Repository Boundaries
This repository owns the web platform and SheAnswers voice-agent integration.
Mobile applications have independent repositories and should not be committed here.
Changes to shared API contracts should be coordinated explicitly across affected repositories.

## Agent-Specific Instructions
When tasks require live Strapi data:
1. Check system environment variables for `STRAPI_API_TOKEN` and `STRAPI_PUBLIC_URL`
2. Use local `.env` files only as fallback
3. For production, prefer `https://api.sheanswers.com` over stale ngrok values
4. Use Strapi REST query parameters instead of raw database access when possible
5. For owner-scoped data, prefer authenticated backend endpoints that enforce restaurant ownership

## Network And Sandbox
If live API requests fail with sandbox/network errors like `EACCES`, rerun the exact read-only command with required network approval. For HTTP errors, inspect status/body without exposing secrets.

## Backend Source Of Truth
Strapi source lives in `web/backend`. Important areas:
- Public booking/order APIs: `web/backend/src/api/booking/controllers/public-booking.ts`
- SheAnswers prompt/tools: `web/backend/src/services/sheAnswersPrompt.ts`, `web/backend/src/services/sheAnswersTools.ts`
- SheAnswers admin/sync controller: `web/backend/src/api/she-answers/controllers/she-answers.ts`
- Restaurant owner endpoints: `web/backend/src/api/restaurant/controllers/restaurant.ts`

After backend schema or controller changes, run:
```bash
cd web/backend
npm.cmd run build
```