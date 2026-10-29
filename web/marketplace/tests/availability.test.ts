import assert from 'node:assert/strict'
import test from 'node:test'

import {
  getDurationForParty,
  getOpenStoredDays,
  getSlotsForDate,
  getSlotsFromOpeningHour,
  isDateOpen,
  jsDateDayToStored,
} from '../lib/utils/availability'
import type { OpeningHour } from '../lib/types/openingHour'

function openingHour(overrides: Partial<OpeningHour> = {}): OpeningHour {
  return {
    id: 1,
    documentId: 'opening-hour-1',
    bookosId: 'opening-hour-1',
    mode: 'booking',
    special: false,
    day: 1,
    open: 1200,
    close: 1400,
    openSec: 0,
    closeSec: 0,
    maxBookings: 0,
    maxGuests: 0,
    maxBookingsInterval: 0,
    maxGuestsInterval: 0,
    onlyCountOnlineBookings: false,
    useDurationByPeople: false,
    seatingActive: true,
    seatingInterval: 30,
    seatingDuration: 60,
    paymentActive: false,
    useWaitlist: false,
    createdAt: '',
    updatedAt: '',
    ...overrides,
  }
}

test('stored weekdays use Monday through Sunday numbering', () => {
  assert.equal(jsDateDayToStored(0), 7)
  assert.equal(jsDateDayToStored(1), 1)
  assert.equal(jsDateDayToStored(6), 6)
})

test('opening day helpers filter special hours and map restaurant/takeaway modes', () => {
  const hours = [
    openingHour({ day: 1, mode: 'restaurant' }),
    openingHour({ id: 2, day: 2, mode: 'takeaway' }),
    openingHour({ id: 3, day: 3, special: true }),
  ]

  assert.deepEqual([...getOpenStoredDays(hours, 'booking')], [1])
  assert.deepEqual([...getOpenStoredDays(hours, 'order')], [2])
  assert.equal(isDateOpen(new Date(2026, 5, 1, 12), hours, 'booking'), true)
  assert.equal(isDateOpen(new Date(2026, 5, 3, 12), hours), false)
})

test('available slots respect interval and keep the final booking inside closing time', () => {
  assert.deepEqual(getSlotsFromOpeningHour(openingHour()), ['12:00', '12:30', '13:00'])
  assert.deepEqual(
    getSlotsFromOpeningHour(openingHour({ seatingInterval: 0, seatingDuration: 90 })),
    ['12:00', '12:30'],
  )
})

test('date slot aggregation excludes special hours and deduplicates matching schedules', () => {
  const date = '2026-06-01'
  const storedDay = jsDateDayToStored(new Date(date).getDay())
  const hours = [
    openingHour({ day: storedDay, mode: 'booking' }),
    openingHour({ id: 2, day: storedDay, mode: 'restaurant', open: 1230, close: 1430 }),
    openingHour({ id: 3, day: storedDay, mode: 'booking', special: true, open: 900, close: 1700 }),
  ]

  assert.deepEqual(getSlotsForDate(hours, date, 'booking'), [
    '12:00', '12:30', '13:00', '13:30',
  ])
})

test('party duration selects the largest matching party threshold and falls back safely', () => {
  const hour = openingHour({
    useDurationByPeople: true,
    durationByPeople: [
      { people: 2, duration: 60 },
      { people: 5, duration: 120 },
      { people: 8, duration: 150 },
    ],
  })

  assert.equal(getDurationForParty(hour, 6), 120)
  assert.equal(getDurationForParty(hour, 2), 60)
  assert.equal(getDurationForParty(hour, 1), 60)
  assert.equal(getDurationForParty(openingHour({ seatingDuration: 0 }), 4), 90)
})
