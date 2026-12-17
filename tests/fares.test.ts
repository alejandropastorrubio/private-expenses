import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { calendarDay, paygByDay, priceDay, seasonPrice, tflDay } from '../src/lib/fares.ts'
import type { Trip, TripMode } from '../src/lib/types.ts'

const trip = (mode: TripMode, time: string, date = '2026-10-06'): Trip => ({ type: 'trip', date, time, mode, zones: '1-2' })
const fares = (...trips: Trip[]) => priceDay(trips).trips.map((t) => t.fare)

// October 2026: bus £1.75, Tube £3.60 peak and £3.10 off-peak. 6 October 2026 is a Tuesday.
describe('priceDay', () => {
  test('peak and off-peak Tube', () => {
    assert.deepEqual(fares(trip('tube', '08:00'), trip('tube', '12:00'), trip('tube', '17:30')), [360, 310, 360])
  })

  test('no peak fares at weekends or on bank holidays', () => {
    assert.deepEqual(fares(trip('tube', '08:00', '2026-10-10')), [310])
    assert.deepEqual(fares(trip('tube', '08:00', '2026-12-25')), [310])
  })

  test('a second bus within an hour of the first is free', () => {
    assert.deepEqual(fares(trip('bus', '08:00'), trip('bus', '08:59'), trip('bus', '09:00')), [175, 0, 175])
  })

  test('both legs of a return logged in one tap are paid', () => {
    assert.deepEqual(fares(trip('bus', '09:00'), trip('bus', '09:00')), [175, 175])
  })

  test('a bus after midnight is the last of the day, not the first', () => {
    const { trips } = priceDay([trip('bus', '00:30'), trip('bus', '08:00'), trip('bus', '18:00')])
    assert.deepEqual(trips.map((t) => [t.time, t.fare]), [['08:00', 175], ['18:00', 175], ['00:30', 175]])
  })

  test('daily cap', () => {
    const day = priceDay([trip('tube', '08:00'), trip('tube', '12:00'), trip('tube', '17:30')])
    assert.deepEqual([day.raw, day.total, day.capped], [1030, 890, true])
  })
})

describe('days', () => {
  test('a TfL day ends at 04:30', () => {
    assert.equal(tflDay('2026-10-07', '04:29'), '2026-10-06')
    assert.equal(tflDay('2026-10-07', '04:30'), '2026-10-07')
  })

  test('editing a trip after midnight does not move it', () => {
    for (const time of ['00:30', '04:29', '04:30', '23:59'])
      assert.equal(tflDay(calendarDay('2026-10-06', time), time), '2026-10-06')
  })
})

test('weekly cap: Monday to Sunday', () => {
  const week = ['05', '06', '07', '08', '09', '10', '11', '12'].flatMap((d) =>
    ['08:00', '12:00', '17:30'].map((t) => trip('tube', t, `2026-10-${d}`)),
  )
  const cost = [...paygByDay(week).values()]
  assert.equal(cost.slice(0, 7).reduce((a, b) => a + b, 0), 4470)
  assert.equal(cost[7], 890) // Monday starts again
})

test('season ticket: whole months plus extra days, less the discount', () => {
  // 1 October to 20 December: 2 months (£343.40) and 20 days (£114.47), rounded to £457.90.
  assert.equal(seasonPrice('travelcard', '2026-10-01', '2026-12-20', 0), 45_790)
  assert.equal(seasonPrice('travelcard', '2026-10-01', '2026-12-20', 0.3), 32_050)
})
