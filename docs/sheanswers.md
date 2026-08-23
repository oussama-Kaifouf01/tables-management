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

