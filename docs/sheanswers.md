# SheAnswers Voice Ordering

SheAnswers is the voice-ordering layer built around ElevenLabs ConvAI agents and backend webhook tools.

## Main Pieces

| File/Area | Purpose |
| --- | --- |
| `web/backend/src/services/sheAnswersPrompt.ts` | Builds system prompt |
| `web/backend/src/services/sheAnswersTools.ts` | Builds ElevenLabs webhook tool schemas |
| `web/backend/src/services/sheAnswersKnowledge.ts` | Builds restaurant knowledge base text |
| `web/backend/src/services/sheAnswersSync.ts` | Syncs prompt, tools, and knowledge |
| `web/backend/src/api/she-answers` | Provisioning, sync, admin, diagnostics |
| `web/backend/src/services/sheAnswersDebugLog.ts` | Tool-call diagnostics |

## Tool Flow for Orders

1. `get_menu`: fetch live menu.
2. `check_order_settings`: check ASAP, collection/scheduled flags, delivery fee mode.
3. `check_order_availability`: scheduled orders only.
4. `create_order`: create pickup/delivery order.

## ASAP vs Scheduled

ASAP:

- Call `check_order_settings`.
- Confirm `acceptAsapOrders` is true.
- Call `create_order` with `asap=true`.
- Do not send `date` or `time`.

Scheduled:

- Collect date and time.
- Call `check_order_availability`.
- Validate chosen slot is returned.
- Call `create_order` with `date=YYYY-MM-DD` and `time=HH:MM`.

## Payload Rules

- `preOrderItems` must be a JSON string array.
- Toppings, extras, modifiers, and included choices go under `selectedOptions` on the parent menu item.
- Never submit toppings/extras as standalone `menuItemDocumentId`.
- `time` for scheduled orders is `HH:MM`, never `HH:MM:SS`.

## Delivery Rules

- If `deliveryFlatFee > 0`, collect only the delivery address. GPS is optional.
- If `deliveryFlatFee` is 0 and `deliveryChargePerKm > 0`, ask for GPS/map location so the backend can calculate distance.
- If both are 0, delivery has no added fee.

## Agent Sync

Owner sync endpoint:

```text
POST /api/she-answers/sync
```

Platform admin endpoints can update prompt/tools/knowledge directly:

```text
PATCH /api/she-answers/admin/agents/:agentId/prompt
PATCH /api/she-answers/admin/agents/:agentId/tools
PATCH /api/she-answers/admin/agents/:agentId/knowledge-base
```

## Diagnostics

Use platform admin diagnostics to inspect:

- Tool name.
- Request payload.
- Response status.
- Backend error message.
- Timing.

When scheduled orders fail, first check:

1. `check_order_availability` response for the target date.
2. Opening-hour modes for `order` or `delivery`.
3. `create_order` request `time` format.
4. `preOrderItems` type and contents.


## Caller identity rollout (December 2026)

New phone orders/reservations store `metadata.sheAnswersCall` separately from `guest.phone`:
`conversationId`, provider-derived `callerId`, the submitted `contactPhone`, verification `status`, and `version: 1`.
The original contact remains available for callbacks, delivery and SMS. Caller identity is obtained from ElevenLabs conversation details after checking the owning agent; a number spoken to the agent never becomes caller ID. Missing/private caller IDs display as unavailable. Provider failures do not block orders; they leave the identity pending, and history independently fetches the caller metadata.

The first backend startup saves a persistent activation timestamp in Strapi's core store. Only conversations starting after that timestamp use caller-only history and exact conversation ID links. No historical records are rewritten. Older history retains its existing display logic.

Rollout order:

1. Deploy backend and frontend.
2. With `STRAPI_API_TOKEN` and `ELEVENLABS_SECRET_KEY` in the environment, run `node web/backend/scripts/bind-sheanswers-conversation-id.mjs` to inspect the tool-only migration.
3. Run the same command with `--apply`. It only patches existing create-order/create-booking tool request schemas to bind `conversationId` to ElevenLabs' `system__conversation_id`; it never writes agent configuration. It verifies agent configuration fingerprints afterward. Custom tool instructions remain unchanged. Unsupported inline tools are reported before any writes.
4. Make a new test call, give a contact number different from the caller number, and verify Call History shows caller ID while Orders displays both numbers.

Do not use agent sync or provisioning to perform this rollout: those broader operations can replace custom prompts. The fix intentionally does not alter restaurant prompts or conversational instructions. `SHEANSWERS_API_URL` can override the production API destination for staging migrations.
