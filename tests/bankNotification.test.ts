import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { parseBankNotification, parseLocaleAmount, type BankPayment } from '../src/lib/bankNotification.ts'

function payment(text: string): BankPayment {
  const r = parseBankNotification(text)
  assert.ok(r.ok, `expected a payment, got: ${r.ok ? '' : r.reason}`)
  return r.payment
}

function rejected(text: string): string {
  const r = parseBankNotification(text)
  assert.ok(!r.ok, `expected a rejection, got: ${JSON.stringify(r)}`)
  return r.reason
}

describe('parseBankNotification', () => {
  test('Spanish wording, apostrophe in the shop name', () => {
    assert.deepEqual(payment("Pagaste 12,40 GBP (14,26 €) en Joe's Diner"), {
      gbpPence: 1240,
      eurCents: 1426,
      merchant: "Joe's Diner",
    })
  })

  test('small amount', () => {
    assert.deepEqual(payment('Pagaste 4,50 GBP (5,32 €) en Corner Coffee'), {
      gbpPence: 450,
      eurCents: 532,
      merchant: 'Corner Coffee',
    })
  })

  test('thousands separators (rent)', () => {
    assert.deepEqual(payment('Pagaste 1.234,56 GBP (1.459,10 €) en Example Lettings'), {
      gbpPence: 123456,
      eurCents: 145910,
      merchant: 'Example Lettings',
    })
  })

  test('symbols in the merchant name survive', () => {
    assert.equal(payment('Pagaste 3,10 GBP (3,66 €) en Salt & Pepper').merchant, 'Salt & Pepper')
    assert.equal(payment('Pagaste 2,00 GBP (2,36 €) en Shop #12 + Co').merchant, 'Shop #12 + Co')
  })

  test('English wording', () => {
    assert.deepEqual(payment('You spent 4.50 GBP (€5.32) at Corner Coffee'), {
      gbpPence: 450,
      eurCents: 532,
      merchant: 'Corner Coffee',
    })
  })

  test('no EUR amount → EUR left for the ECB estimate', () => {
    assert.deepEqual(payment('Pagaste 12,00 GBP en TfL Travel Charge'), {
      gbpPence: 1200,
      eurCents: null,
      merchant: 'TfL Travel Charge',
    })
  })

  test('non-breaking spaces, line breaks and a final full stop', () => {
    assert.deepEqual(payment("Pagaste\u00a012,40\u00a0GBP\n(14,26\u202f€) en Joe's Diner."), {
      gbpPence: 1240,
      eurCents: 1426,
      merchant: "Joe's Diner",
    })
  })

  test('unknown wording without merchant still gives the amounts', () => {
    assert.deepEqual(payment('Pago de 7,20 GBP (8,51 €)'), { gbpPence: 720, eurCents: 851, merchant: undefined })
  })

  test('€-only payment is ignored', () => {
    assert.match(rejected('Pagaste 5,00 € en Super Uno'), /No £ amount/)
  })

  test('refunds are not expenses', () => {
    assert.match(rejected('Recibiste un reembolso de 5,00 GBP (5,91 €) de Amazon'), /Refund/)
    assert.match(rejected('Refund of 5.00 GBP (€5.91) from Amazon'), /Refund/)
  })

  test('declined payments are not expenses', () => {
    assert.match(rejected('Pago rechazado: 9,99 GBP (11,81 €) en Netflix'), /declined/)
    assert.match(rejected('Your payment of 9.99 GBP at Netflix was declined'), /declined/)
  })

  test('refund words inside a shop name do not block the payment', () => {
    assert.equal(payment('Pagaste 6,00 GBP (7,09 €) en Cancel Culture Café').merchant, 'Cancel Culture Café')
    assert.equal(payment('Pagaste 6,00 GBP (7,09 €) en Received Goods Ltd').gbpPence, 600)
  })

  test('confirmation prompt and empty text are ignored', () => {
    assert.match(rejected('Aprueba la compra'), /No £ amount/)
    assert.match(rejected(''), /No £ amount/)
  })
})

describe('parseLocaleAmount', () => {
  const cases: [string, number | null][] = [
    ['130,00', 13000],
    ['4,5', 450],
    ['4.50', 450],
    ['1.234,56', 123456],
    ['1,234.56', 123456],
    ['1,234', 123400],
    ['1.234', 123400],
    ['1 234,56', 123456],
    ['12', 1200],
    ['0,00', null],
    ['1234567,00', null],
    ['abc', null],
  ]
  for (const [input, pence] of cases) test(`"${input}" → ${pence}`, () => assert.equal(parseLocaleAmount(input), pence))
})
