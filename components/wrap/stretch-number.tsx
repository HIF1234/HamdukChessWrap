"use client"

import { useEffect, useState } from "react"
import { useReducedMotion } from "framer-motion"
import { cn } from "@/lib/utils"

const defaultFormat = (n: number) => Math.round(n).toLocaleString("en-US")

/**
 * Font size that keeps `text` on one line inside the card: never above maxRem,
 * and shrinking with the card's width (cqw: the story frame is a size container).
 */
export function fitSize(text: string, maxRem: number): string {
  return `min(${maxRem}rem, ${(105 / Math.max(text.length, 1)).toFixed(1)}cqw)`
}

/**
 * The signature effect (plan §6): a big number counts up while Anybody stretches
 * from condensed to wide. With reduced motion it simply shows the final value.
 */
export function StretchNumber({
  value,
  format = defaultFormat,
  from = 50,
  to = 120,
  duration = 1200,
  maxRem,
  className,
  style,
}: {
  value: number
  format?: (n: number) => string
  from?: number
  to?: number
  duration?: number
  /** Fit to the card width, at most this size */
  maxRem?: number
  className?: string
  style?: React.CSSProperties
}) {
  const reduce = useReducedMotion()
  const [progress, setProgress] = useState(reduce ? 1 : 0)

  useEffect(() => {
    if (reduce) {
      setProgress(1)
      return
    }
    let raf = 0
    const start = performance.now()
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / duration)
      setProgress(1 - Math.pow(1 - k, 3))
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, duration, reduce])

  return (
    <span
      className={cn("font-display font-extrabold tabular-nums leading-none", className)}
      style={{
        fontStretch: `${from + (to - from) * progress}%`,
        ...(maxRem ? { fontSize: fitSize(format(value), maxRem) } : null),
        ...style,
      }}
    >
      <span className="sr-only">{format(value)}</span>
      <span aria-hidden="true">{format(value * progress)}</span>
    </span>
  )
}
