import { useLayoutEffect, useRef, useState } from 'react'
import { niceTicks } from '../lib/chart'

export type Column = { key: string; label: string; value: number; detail: string }

type Props = {
  data: Column[]
  format: (minor: number) => string
  /** Compact axis tick formatter (major units). */
  tick: (major: number) => string
  height?: number
  /** Optional horizontal reference line (e.g. average), in minor units. */
  reference?: { value: number; label: string }
  /** Show every n-th x label (others stay in the tooltip / table). */
  labelEvery?: number
  /** Compact value label on top of each column (only for few columns). */
  valueLabel?: (minor: number) => string
  ariaLabel: string
}

const PAD = { top: 22, right: 8, bottom: 22, left: 40 }

function roundedTop(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h)
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`
}

export function ColumnChart({
  data,
  format,
  tick,
  height = 180,
  reference,
  labelEvery = 1,
  valueLabel,
  ariaLabel,
}: Props) {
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

  const ticks = niceTicks(Math.max(...data.map((d) => d.value), reference?.value ?? 0) / 100)
  const top = ticks[ticks.length - 1] * 100
  const plotW = width - PAD.left - PAD.right
  const plotH = height - PAD.top - PAD.bottom
  const band = plotW / data.length
  const barW = Math.max(1, Math.min(24, band - 2)) // 2px surface gap, capped at 24px
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH
  const cx = (i: number) => PAD.left + band * i + band / 2

  const act = active == null ? null : data[active]

  return (
    <div className="chart" ref={wrap}>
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

        {data.map((d, i) => {
          const h = (d.value / top) * plotH
          return (
            <g
              key={d.key}
              tabIndex={0}
              role="button"
              aria-label={`${d.detail}: ${format(d.value)}`}
              onPointerEnter={() => setActive(i)}
              onPointerLeave={() => setActive(null)}
              onPointerDown={() => setActive(i)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              className={active === i ? 'col active' : 'col'}
            >
              {/* hit target: the whole band, taller than the mark */}
              <rect x={PAD.left + band * i} y={PAD.top} width={band} height={plotH} fill="transparent" />
              {d.value > 0 && (
                <path d={roundedTop(cx(i) - barW / 2, y(d.value), barW, Math.max(h, 1))} className="bar" />
              )}
              {valueLabel && d.value > 0 && (
                <text x={cx(i)} y={y(d.value) - 6} className="value" textAnchor="middle">
                  {valueLabel(d.value)}
                </text>
              )}
              {i % labelEvery === 0 && (
                <text x={cx(i)} y={height - 6} className="tick" textAnchor="middle">
                  {d.label}
                </text>
              )}
            </g>
          )
        })}

        {reference && reference.value > 0 && (
          <g className="ref" aria-hidden="true">
            <line x1={PAD.left} x2={width - PAD.right} y1={y(reference.value)} y2={y(reference.value)} />
            <text x={width - PAD.right} y={y(reference.value) - 5} textAnchor="end">
              {reference.label}
            </text>
          </g>
        )}
      </svg>

      {act && active != null && (
        <div
          className="tooltip"
          style={{
            left: Math.min(Math.max(cx(active), 60), width - 60),
            top: Math.max(0, y(act.value) - 52),
          }}
        >
          <strong>{format(act.value)}</strong>
          <span>{act.detail}</span>
        </div>
      )}
    </div>
  )
}
