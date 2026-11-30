# Ordevo Documentation

This directory documents Ordevo: the restaurant web app, Strapi backend, public customer page, SheAnswers voice ordering, and companion Expo mobile apps.

## Start Here

- [System Overview](./system-overview.md)
- [Local Setup](./local-setup.md)
- [Frontend Web App](./frontend-web-app.md)
- [Backend API](./backend-api.md)
- [Mobile Apps](./mobile-apps.md)
- [POS Implementation Summary](./pos-implementation-summary.md)
- [SheAnswers Voice Ordering](./sheanswers.md)
- [Operations Runbook](./operations-runbook.md)
- [Data Model](./data-model.md)
- [Product Screens](./screens.md)
- [Engineering Rules](./engineering-rules.md)
- [Automated Tests](./testing.md)
- [UAT Inventory CSV](./uat-inventory.csv)
- [FAQ](./faq.md)
- [User Guide](./user-guide/README.md)
- [LLM User Support Knowledge Base](./user-guide/llm-knowledge-base.md)

## Main Applications

| Repository/path | App | Purpose |
| --- | --- | --- |
| `web/frontend/` | Ordevo restaurant app (`app.sheanswers.com`) | Bookings, floor plan, customers, POS, settings |
| `web/marketplace/` | Customer marketplace (`sheanswers.com`) | Restaurant discovery, booking, ordering, history, live status |
| `web/backend/` | Strapi API | Auth, restaurant data, bookings, orders, SheAnswers tools, public APIs |
| [`sheanswers-order-receiver-app`](https://github.com/oussama-Kaifouf01/sheanswers-order-receiver-app) | Sunmi/receiver app | Live order queue, alerts, printing, accept/decline orders |
| [`restaurant-admin-order-app`](https://github.com/oussama-Kaifouf01/restaurant-admin-order-app) | Admin mobile app | Lightweight mobile order/customer management |
| `automated opentable/` | OpenTable automation | Browser automation service for OpenTable workflows |

The web frontend and backend remain together in this repository. The two mobile apps are versioned and released independently; clone their repositories next to this checkout when working across projects.

## Current Production Endpoints

| Service | URL |
| --- | --- |
| Backend API | `https://api.sheanswers.com` |
| Public API prefix | `https://api.sheanswers.com/api` |
| Restaurant app | `https://app.sheanswers.com` |
| Customer marketplace | `https://sheanswers.com` |
| Frontend production behavior | Uses `https://api.sheanswers.com` when hosted on `sheanswers.com` |

Do not store secrets in these docs. Reference environment variable names only.
