import type { CategoryId } from './types'

export type Category = { id: CategoryId; label: string; short: string; emoji: string }

export const CATEGORIES: Category[] = [
  { id: 'groceries', label: 'Groceries', short: 'Groceries', emoji: '🛒' },
  { id: 'eating_out', label: 'Eating out', short: 'Eating out', emoji: '🍽️' },
  { id: 'coffee', label: 'Coffee & snacks', short: 'Coffee', emoji: '☕' },
  { id: 'transport', label: 'Transport (TfL)', short: 'Transport', emoji: '🚇' },
  { id: 'bike', label: 'Bike', short: 'Bike', emoji: '🚲' },
  { id: 'rent', label: 'Rent', short: 'Rent', emoji: '🏠' },
  { id: 'bills', label: 'Bills & phone', short: 'Bills', emoji: '💡' },
  { id: 'going_out', label: 'Going out', short: 'Going out', emoji: '🎭' },
  { id: 'shopping', label: 'Shopping', short: 'Shopping', emoji: '🛍️' },
  { id: 'health', label: 'Health', short: 'Health', emoji: '💊' },
  { id: 'trips', label: 'Trips', short: 'Trips', emoji: '✈️' },
  { id: 'sport', label: 'Sport & societies', short: 'Sport', emoji: '🏅' },
  { id: 'other', label: 'Other', short: 'Other', emoji: '➕' },
]

const byId = new Map(CATEGORIES.map((c) => [c.id, c]))
export const category = (id: CategoryId) => byId.get(id) ?? CATEGORIES[CATEGORIES.length - 1]
