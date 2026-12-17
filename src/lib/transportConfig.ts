/** Periods compared on the Transport tab, e.g. university terms. Example dates: set your own. */
export const TERMS = [
  { name: 'Term 1', start: '2026-10-01', end: '2026-12-20' },
  { name: 'Term 2', start: '2027-01-10', end: '2027-03-20' },
  { name: 'Term 3', start: '2027-04-20', end: '2027-06-20' },
] as const

/** 18+ Student Oyster: 30% off Travelcards and Bus & Tram passes (the card's own fee is not counted). */
export const STUDENT_DISCOUNT = 0.3

/** Suggested bike purchase, added to Expenses (category Bike) on request. Resale is never counted. */
export const BIKE_PURCHASE = [
  { label: 'Bike', gbpPence: 12_000 },
  { label: 'Lock & helmet', gbpPence: 3_000 },
]

/** A day counts as rainy from this much precipitation. */
export const RAINY_MM = 1
