import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { niceTicks } from '../lib/chart'

export type Series = { key: string; label: string; className: string; values: number[] }

type Props = {
  series: Series[]
  xLabels: string[] // one per index, also used in the tooltip
  format: (minor: number) => string
  tick: (major: number) => string
  height?: number
  ariaLabel: string
}

const PAD = { top: 12, right: 12, bottom: 22, left: 44 }

export function LineChart({ series, xLabels, format, tick, height = 220, ariaLabel }: Props) {
  const wrap = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(320)
  const [active, setActive] = useState<number | null>(null)

  useLayoutEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(200, entry.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const n = xLabels.length
  const ticks = niceTicks(Math.max(0, ...series.flatMap((s) => s.values)) / 100)
  const top = ticks[ticks.length - 1] * 100
  const plotW = width - PAD.left - PAD.right
  const plotH = height - PAD.top - PAD.bottom
  const x = (i: number) => PAD.left + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW)
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH
  const labelStep = Math.max(1, Math.ceil(n / 5))

  function onMove(e: PointerEvent<SVGRectElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    const rel = (e.clientX - r.left) / r.width
    setActive(Math.min(n - 1, Math.max(0, Math.round(rel * (n - 1)))))
  }

  const tipX = active == null ? 0 : Math.min(Math.max(x(active), 70), width - 70)

  return (
    <div className="chart" ref={wrap}>
      <ul className="legend">
        {series.map((s) => (
          <li key={s.key}>
            <span className={`key-line ${s.className}`} aria-hidden="true" />
            {s.label}
          </li>
        ))}
      </ul>
      <svg width={width} height={height} role="img" aria-label={ariaLabel}>
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={PAD.left}
              x2={width - PAD.right}
              y1={y(t * 100)}
              y2={y(t * 100)}
              className={t === 0 ? 'axis' : 'grid'}
            />
            <text x={PAD.left - 6} y={y(t * 100)} className="tick" textAnchor="end" dy="0.32em">
              {tick(t)}
            </text>
          </g>
        ))}
        {xLabels.map((l, i) =>
          i % labelStep === 0 ? (
            <text key={l} x={x(i)} y={height - 6} className="tick" textAnchor="middle">
              {l}
            </text>
          ) : null,
        )}
        {series.map((s) => (
          <g key={s.key} className={s.className}>
            <polyline
              className="line"
              points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')}
            />
            {n > 0 && <circle className="dot" cx={x(n - 1)} cy={y(s.values[n - 1])} r={4} />}
          </g>
        ))}
        {active != null && (
          <g aria-hidden="true">
            <line className="crosshair" x1={x(active)} x2={x(active)} y1={PAD.top} y2={PAD.top + plotH} />
            {series.map((s) => (
              <circle key={s.key} className={`dot ${s.className}`} cx={x(active)} cy={y(s.values[active])} r={4} />
            ))}
          </g>
        )}
        <rect
          x={PAD.left}
          y={PAD.top}
          width={plotW}
          height={plotH}
          fill="transparent"
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => setActive(null)}
        />
      </svg>
      {active != null && (
        <div className="tooltip tooltip-list" style={{ left: tipX, top: PAD.top + 28 }}>
          <span>{xLabels[active]}</span>
          {series.map((s) => (
            <span key={s.key} className="tip-row">
              <span className={`key-line ${s.className}`} aria-hidden="true" />
              <strong>{format(s.values[active])}</strong>
              <span>{s.label}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
