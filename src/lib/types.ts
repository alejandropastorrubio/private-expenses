export type CategoryId =
  | 'groceries'
  | 'eating_out'
  | 'coffee'
  | 'transport'
  | 'bike'
  | 'rent'
  | 'bills'
  | 'going_out'
  | 'shopping'
  | 'health'
  | 'trips'
  | 'sport'
  | 'other'

/** Amounts are integers (pence / cents) to avoid floating-point drift. */
export type Expense = {
  type: 'expense'
  date: string // YYYY-MM-DD, London local date
  time: string // HH:mm, London local time
  gbpPence: number
  eurCents: number | null // null = no exchange rate known yet
  eurExact: boolean // true = EUR amount taken from the bank notification
  eurRate: number | null // GBP→EUR rate used for the estimate
  eurRateFinal: boolean // false = provisional rate, will be refreshed when online
  category: CategoryId
  merchant?: string
  note?: string
  source: 'manual' | 'auto'
  clubId?: string // society this payment belongs to (Sport tab)
}

export type TripMode = 'bike' | 'bus' | 'tube'

export type Trip = {
  type: 'trip'
  date: string // TfL day (04:30 → 04:29 next morning)
  time: string // HH:mm, London local time
  mode: TripMode
  zones: '1-2'
}

/** A society / club membership. What it cost = all expenses linked to it. */
export type Club = {
  type: 'club'
  name: string
  emoji: string
  start: string // joined, YYYY-MM-DD
  end: string // membership ends; used for the projected cost per session
}

/** One attended session of a club. */
export type Session = {
  type: 'session'
  clubId: string
  date: string // YYYY-MM-DD, London local date
  time: string // HH:mm
}

export type RecordData = Expense | Trip | Club | Session

/** A decrypted row, in memory only. What is stored and synced is `StoredRow` (db.ts), with the data encrypted. */
export type RecordRow = {
  id: string
  updatedAt: string // ISO timestamp
  deleted: boolean // tombstone, needed for sync
  data: RecordData
}
