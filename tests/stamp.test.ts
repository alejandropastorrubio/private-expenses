import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nextStamp } from '../src/lib/stamp.ts'

const MONDAY = '2026-10-05T10:00:00.000Z'
const TUESDAY = '2026-10-06T10:00:00.000Z'
const WEDNESDAY = Date.parse('2026-10-07T10:00:00.000Z')

test('an edit is stamped with the current time', () => {
  assert.equal(nextStamp(MONDAY, false, WEDNESDAY), '2026-10-07T10:00:00.000Z')
})

test('an edit beats the version it changes even if the clock runs slow', () => {
  assert.ok(nextStamp(TUESDAY, false, Date.parse(MONDAY)) > TUESDAY)
})

test("an automatic update does not beat another device's later edit", () => {
  // This device last saw Monday's version. The other one edited it on Tuesday. The rate arrives on Wednesday.
  const automatic = nextStamp(MONDAY, true, WEDNESDAY)
  assert.ok(automatic > MONDAY && automatic < TUESDAY)
})
