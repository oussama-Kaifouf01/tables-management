# SheAnswers Voice Assistant

SheAnswers lets callers place reservations or food orders by phone.

## What It Can Do

Depending on restaurant settings, SheAnswers can:

- Answer basic restaurant questions from the knowledge base.
- Check booking availability.
- Create reservation requests.
- Read the live menu.
- Take pickup or delivery orders.
- Handle ASAP or scheduled food orders.
- Transfer callers to staff when needed.

## Setup Checklist

1. Enable SheAnswers feature.
2. Provision the voice agent.
3. Assign a phone number.
4. Set whether bookings are allowed.
5. Set whether orders are allowed.
6. Make sure opening hours are correct.
7. Make sure the menu is correct.
8. Sync the agent.
9. Test a call.

## Order Rules

SheAnswers must:

- Use the live menu.
- Confirm the order before submitting.
- Use ASAP only when ASAP is enabled.
- Validate scheduled order slots.
- Send scheduled times as `HH:MM`.
- Send order items in the correct backend format.

## Delivery Rules

For flat-fee delivery, SheAnswers collects the address and does not need GPS.

For per-km delivery, SheAnswers should ask for a GPS/map location.

## When to Transfer to Staff

Transfer or offer human help for:

- Complaints.
- Allergens.
- Catering/events.
- Parking or special questions not in the knowledge base.
- Unclear requests after repeated attempts.
- Technical trouble creating an order or booking.

