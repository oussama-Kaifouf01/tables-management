# Repository boundaries

This repository owns the Ordevo web platform and the SheAnswers voice-agent integration:

- `web/frontend/` - React/Vite web application
- `web/backend/` - Strapi API and data model
- `docs/` - shared platform documentation

The following applications have independent Git history, dependencies, builds, releases, and environment configuration:

- [`restaurant-admin-order-app`](https://github.com/oussama-Kaifouf01/restaurant-admin-order-app)
- [`sheanswers-order-receiver-app`](https://github.com/oussama-Kaifouf01/sheanswers-order-receiver-app)

For local cross-project work, clone all three repositories under one parent directory. Do not copy the mobile applications back into this repository or commit generated mobile build artifacts here.

Changes to a shared API contract should be coordinated explicitly across the affected repositories. Land backward-compatible backend changes first, then update each client independently.
