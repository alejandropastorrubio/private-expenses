import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  decryptJson,
  deriveKek,
  encryptJson,
  fromB64,
  newDataKey,
  newRecoveryKey,
  parseRecoveryKey,
  randomBytes,
  toB64,
  unwrapDataKey,
  wrapDataKey,
} from '../src/lib/crypto.ts'

const trip = (mode: string) => ({ type: 'trip', date: '2026-10-06', time: '08:00', mode, zones: '1-2' })

describe('records', () => {
  test('come back as they were', async () => {
    const key = await newDataKey()
    const value = { merchant: 'Café Ñandú 🍰', gbpPence: 1240 }
    assert.deepEqual(await decryptJson(key, 'a', await encryptJson(key, 'a', value)), value)
  })

  test("one record's content is rejected under another record's ID", async () => {
    const key = await newDataKey()
    const blob = await encryptJson(key, 'a', trip('bus'))
    await assert.rejects(decryptJson(key, 'b', blob))
  })

  test('a changed byte is rejected', async () => {
    const key = await newDataKey()
    const bytes = fromB64(await encryptJson(key, 'a', trip('bus')))
    bytes[20] ^= 1
    await assert.rejects(decryptJson(key, 'a', toB64(bytes)))
  })

  test('size does not reveal the kind of trip', async () => {
    const key = await newDataKey()
    const sizes = await Promise.all(['bus', 'tube', 'bike'].map(async (m) => (await encryptJson(key, 'a', trip(m))).length))
    assert.equal(new Set(sizes).size, 1)
  })

  test('the same content never encrypts to the same blob', async () => {
    const key = await newDataKey()
    assert.notEqual(await encryptJson(key, 'a', 1), await encryptJson(key, 'a', 1))
  })
})

describe('recovery key', () => {
  test('has 160 bits and survives being typed in lower case without dashes', () => {
    const key = newRecoveryKey()
    assert.match(key, /^([A-Z2-9]{4}-){7}[A-Z2-9]{4}$/)
    assert.equal(parseRecoveryKey(key)!.length, 20)
    assert.deepEqual(parseRecoveryKey(key.toLowerCase().replaceAll('-', ' ')), parseRecoveryKey(key))
  })

  test('malformed keys are rejected', () => {
    assert.equal(parseRecoveryKey('ABCD'), null)
    assert.equal(parseRecoveryKey('0'.repeat(32)), null)
  })

  test('opens the data key, as a key that cannot be read out; another one does not', async () => {
    const dataKey = await newDataKey()
    const salt = randomBytes(32)
    const recovery = parseRecoveryKey(newRecoveryKey())!
    const wrapped = await wrapDataKey(dataKey, await deriveKek(recovery, salt))
    const opened = await unwrapDataKey(wrapped, await deriveKek(recovery, salt))
    assert.equal(opened.extractable, false)
    assert.equal(await decryptJson(opened, 'a', await encryptJson(dataKey, 'a', 'hello')), 'hello')
    const other = await deriveKek(parseRecoveryKey(newRecoveryKey())!, salt)
    await assert.rejects(unwrapDataKey(wrapped, other))
  })
})
