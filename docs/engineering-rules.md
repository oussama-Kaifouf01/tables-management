# Engineering Rules

## General

- Read existing code before changing behavior.
- Keep changes scoped to the requested workflow.
- Prefer existing query hooks, stores, components, and API helpers.
- Do not commit secrets.
- Use `documentId` for Strapi v5 public identifiers.
- Do not revert unrelated local changes.

## Backend

- Keep public endpoint payloads compatible with the customer page and SheAnswers tools.
- Validate scheduled order times against opening hours.
- Treat `HH:MM` as the order/reservation time format at API boundaries.
- Keep ASAP behavior explicit.
- Keep `deliveryFlatFee` and `deliveryChargePerKm` separate.
- Prefer adding fields to content-type schemas instead of overloading unrelated fields.

## Frontend

- Use TanStack Query hooks for server state.
- Use Zustand stores for persisted UI/app state.
- Use React Hook Form and Zod for forms.
- Keep operational screens compact and scan-friendly.
- Use Lucide icons where available.
- Avoid nested cards and decorative clutter in admin workflows.

## Mobile

- Use EAS Update only for compatible JS/TS changes.
- Rebuild native binaries for native/runtime/app config changes.
- Receiver app must remain reliable on Sunmi devices: printing, ringtone, push registration, and offline/error states are critical paths.

## SheAnswers

- Tool instructions and prompt instructions must not contradict each other.
- `preOrderItems` is a JSON string array for ElevenLabs tool calls.
- Scheduled order time is `HH:MM`, not `HH:MM:SS`.
- Do not let the agent invent menu items, toppings, extras, or availability.
- Always use live `get_menu` data for order item ids.

## Documentation

- Update `/docs` when changing system behavior, deployment steps, public APIs, app screens, or operational rules.
- Keep docs factual and avoid secrets.
- Prefer short examples over long generated dumps.

