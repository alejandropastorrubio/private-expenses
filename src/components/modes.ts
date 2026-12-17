import type { TripMode } from '../lib/types'

export const MODES: { id: TripMode; label: string; emoji: string }[] = [
  { id: 'bike', label: 'Bike', emoji: '🚲' },
  { id: 'bus', label: 'Bus', emoji: '🚌' },
  { id: 'tube', label: 'Tube', emoji: '🚇' },
]

export const modeEmoji = (m: TripMode) => MODES.find((x) => x.id === m)?.emoji ?? ''
