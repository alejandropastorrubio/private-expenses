import { useEffect, useState } from 'react'
import { db, type DayWeather } from './db'
import { addDays, todayLondon } from './dates'
import { RAINY_MM } from './transportConfig'

// Open-Meteo, central London coordinates only — never the user's location.
const Q = 'latitude=51.5072&longitude=-0.1276&daily=weather_code,precipitation_sum,temperature_2m_max&timezone=Europe%2FLondon'
const FORECAST = 'https://api.open-meteo.com/v1/forecast'
const ARCHIVE = 'https://archive-api.open-meteo.com/v1/archive'
const RECHECK_MS = 3 * 60 * 60 * 1000

type Daily = { time: string[]; weather_code: number[]; precipitation_sum: (number | null)[]; temperature_2m_max: (number | null)[] }

async function fetchRange(base: string, start: string, end: string): Promise<DayWeather[]> {
  const res = await fetch(`${base}?${Q}&start_date=${start}&end_date=${end}`, {
    signal: AbortSignal.timeout(8000),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  })
  if (!res.ok) return []
  const body = (await res.json()) as { daily?: Daily }
  const d = body.daily
  if (!d || !Array.isArray(d.time)) return []
  const today = todayLondon()
  const now = new Date().toISOString()
  return d.time.flatMap((date, i) =>
    d.precipitation_sum[i] == null
      ? []
      : [
          {
            date,
            precipMm: d.precipitation_sum[i] ?? 0,
            code: d.weather_code[i] ?? 0,
            tmax: d.temperature_2m_max[i] ?? 0,
            final: date < addDays(today, -2),
            fetchedAt: now,
          },
        ],
  )
}

/** Weather per day for start..end (inclusive, clipped to today), cached on the device. */
export async function loadWeather(start: string, end: string) {
  const today = todayLondon()
  if (end > today) end = today
  const store = await db()
  const cached = new Map((await store.getAll('weather')).map((w) => [w.date, w]))
  const missing: string[] = []
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const w = cached.get(d)
    if (!w || (!w.final && Date.now() - Date.parse(w.fetchedAt) > RECHECK_MS)) missing.push(d)
  }
  if (missing.length && navigator.onLine) {
    try {
      const from = missing[0]
      const forecastFrom = addDays(today, -85) // forecast API covers ~3 months back
      const parts: Promise<DayWeather[]>[] = []
      if (from < forecastFrom) parts.push(fetchRange(ARCHIVE, from, addDays(forecastFrom, -1)))
      parts.push(fetchRange(FORECAST, from > forecastFrom ? from : forecastFrom, end))
      const fresh = (await Promise.all(parts)).flat()
      const tx = store.transaction('weather', 'readwrite')
      await Promise.all([...fresh.map((w) => tx.store.put(w)), tx.done])
      for (const w of fresh) cached.set(w.date, w)
    } catch {
      /* offline or API down: show what we have */
    }
  }
  return cached
}

export function useWeather(start: string, end: string) {
  const [map, setMap] = useState<Map<string, DayWeather>>(new Map())
  useEffect(() => {
    let alive = true
    void loadWeather(start, end).then((m) => alive && setMap(m))
    return () => {
      alive = false
    }
  }, [start, end])
  return map
}

export function weatherEmoji(w: DayWeather | undefined) {
  if (!w) return ''
  const c = w.code
  if (c >= 95) return '⛈️'
  if (c >= 71 && c <= 77) return '❄️'
  // Rain icons only when it counts as a rainy day (see RAINY_MM); drizzle shows as cloudy.
  if (c >= 51 && w.precipMm < RAINY_MM) return '⛅'
  if (c >= 80) return '🌦️'
  if (c >= 51) return '🌧️'
  if (c >= 45) return '🌫️'
  if (c >= 1) return '⛅'
  return '☀️'
}
