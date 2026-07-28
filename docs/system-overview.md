# System Overview

TablesManagement is a multi-tenant restaurant operations platform. Each user owns one restaurant, and most data is scoped to that restaurant.

## Product Areas

- Restaurant admin web app: dashboard, bookings, floor plan, opening hours, customers, customer page settings, POS, SheAnswers settings, platform admin tools.
- Public customer page: guest-facing reservations and collection/delivery orders.
- Backend API: Strapi 5 content types, custom public endpoints, SheAnswers webhooks, order notification lifecycles.
- Sunmi order receiver app: Android/Expo app for restaurants to receive, print, ring, accept, decline, and track orders.
- Admin order app: smaller Expo app for busy admins to manage customer orders and related customer/order details.
- SheAnswers voice ordering: ElevenLabs agent connected to backend tools for menu, availability, and order creation.

## High-Level Flow

1. Restaurant owner logs into the web app.
2. Auth context loads the owner restaurant through `/api/restaurants/me`.
3. Web app reads and writes restaurant-scoped resources through Strapi REST endpoints.
4. Public customers use `/:slug` customer pages that call unauthenticated public APIs.
5. SheAnswers calls public tools from ElevenLabs webhook tools.
6. Orders/bookings create backend records and lifecycle hooks notify connected devices.
7. Receiver apps fetch live order queues and receive realtime/push notifications.

## Technology Stack

| Area | Technologies |
| --- | --- |
| Backend | Strapi 5, Node.js, TypeScript, SQLite locally, REST APIs, Socket.IO/WebSocket helpers |
| Frontend | React 19, Vite, TypeScript, React Router, TanStack Query, Zustand, Tailwind, React Hook Form, Zod |
| Mobile | Expo SDK 54, React Native 0.81, EAS Build/Update, Expo Updates |
| Voice | ElevenLabs ConvAI agents, webhook tools, generated prompts, knowledge base docs |
| Printing | Sunmi native printer library in receiver app, browser receipt printing in web POS |
| Maps/Delivery | Google Maps picker in frontend, OSRM route estimate fallback in backend |

## Tenancy Model

- One user account owns one restaurant.
- `restaurants/me` returns the authenticated user's restaurant.
- Most mutations should use restaurant-scoped hooks/endpoints, not broad public collections.
- Public endpoints resolve restaurant by slug and apply booking/customer-page settings.

## Important Concepts

- `documentId`: Strapi v5 stable public document identifier. Prefer this in APIs and UI.
- `id`: internal numeric database id. Avoid using it across public boundaries unless a Strapi relation requires it.
- `bookingKind`: `reservation` or `order`.
- `fulfillmentMethod`: `pickup` or `delivery`.
- ASAP order: immediate order. Backend timestamps it using restaurant timezone.
- Scheduled order: order with explicit `date` and `time`, validated against order/delivery opening hours.

