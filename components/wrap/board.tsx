"use client"

import { useMemo, useState } from "react"
import { Chess, type Square } from "chess.js"
import { cn } from "@/lib/utils"

/**
 * A small tap-to-move board for the interactive cards. Tap a piece, then a
 * square (dots show where it can go). Pieces are our own flat SVG shapes, so
 * they look the same on every phone and cost almost nothing to load.
 */

type PieceType = "p" | "n" | "b" | "r" | "q" | "k"
const NAMES: Record<PieceType, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" }

export function Piece({ type, color, className, outline }: { type: PieceType; color: "w" | "b"; className?: string; outline?: string }) {
  const fill = color === "w" ? "#FFFFFF" : "#141414"
  // On a dark background a black piece needs a light outline to be seen.
  const line = outline ?? "#141414"
  const detail = color === "w" ? "#141414" : "#FFFFFF"
  return (
    <svg viewBox="0 0 45 45" className={className} aria-hidden="true">
      <g fill={fill} stroke={line} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round">
        <rect x="11" y="33" width="23" height="5.5" rx="2" />
        {type === "p" && (
          <>
            <path d="M17 33 L19.5 22 H25.5 L28 33 Z" />
            <circle cx="22.5" cy="16" r="6" />
          </>
        )}
        {type === "r" && (
          <>
            <path d="M15.5 33 L16.5 20 H28.5 L29.5 33 Z" />
            <path d="M13.5 11 H17.5 V14 H20.5 V11 H24.5 V14 H27.5 V11 H31.5 V20 H13.5 Z" />
          </>
        )}
        {type === "b" && (
          <>
            <path d="M16.5 33 L18 26 H27 L28.5 33 Z" />
            <path d="M22.5 8.5 C29.5 13.5 30.5 21.5 26.5 26 H18.5 C14.5 21.5 15.5 13.5 22.5 8.5 Z" />
            <circle cx="22.5" cy="7" r="2.2" />
            <path d="M25 14 L20.5 20" stroke={detail} strokeWidth={1.8} fill="none" />
          </>
        )}
        {type === "n" && (
          <>
            <path d="M30.5 33 L29.5 23 C29.5 16 27 11.5 21.5 10 L20.5 6.5 L17.5 10 C13.5 12 11 16.5 11 21 L13 23.5 L17.5 20.5 C18.5 21.5 18.8 23 17.5 25 L15 33 Z" />
            <circle cx="19" cy="14.5" r="1.3" fill={detail} stroke="none" />
          </>
        )}
        {type === "q" && (
          <>
            <path d="M11.5 15 L15.5 28 L18.5 13.5 L22.5 27 L26.5 13.5 L29.5 28 L33.5 15 L30.5 33 H14.5 Z" />
            <circle cx="11.5" cy="13.5" r="2.2" />
            <circle cx="18.5" cy="11.5" r="2.2" />
            <circle cx="26.5" cy="11.5" r="2.2" />
            <circle cx="33.5" cy="13.5" r="2.2" />
          </>
        )}
        {type === "k" && (
          <>
            <path d="M13.5 19 C13.5 15.5 31.5 15.5 31.5 19 L28.5 33 H16.5 Z" />
            <path d="M21 5 H24 V8 H27 V11 H24 V15.5 H21 V11 H18 V8 H21 Z" />
            <path d="M16 27 H29" stroke={detail} strokeWidth={1.4} fill="none" />
          </>
        )}
      </g>
    </svg>
  )
}

export type BoardMark = { from: string; to: string; tone: "good" | "bad" | "info" }

interface BoardProps {
  fen: string
  orientation: "white" | "black"
  /** Called with a legal move; return nothing. Ignored when disabled. */
  onMove?: (move: { from: string; to: string; san: string }) => void
  disabled?: boolean
  marks?: BoardMark[]
  className?: string
}

const FILES = "abcdefgh"
const TONE = { good: "rgba(0,135,81,0.75)", bad: "rgba(228,87,46,0.75)", info: "rgba(255,194,14,0.8)" }

export function Board({ fen, orientation, onMove, disabled, marks = [], className }: BoardProps) {
  const game = useMemo(() => {
    try {
      return new Chess(fen)
    } catch {
      return null
    }
  }, [fen])
  const [selected, setSelected] = useState<string | null>(null)

  const targets = useMemo(() => {
    if (!game || !selected) return new Map<string, string>()
    return new Map(game.moves({ square: selected as Square, verbose: true }).map((m) => [m.to as string, m.san]))
  }, [game, selected])

  if (!game) return null
  const turn = game.turn()
  const rows = game.board()
  const ranks = orientation === "white" ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0]
  const cols = orientation === "white" ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0]
  const markAt = (sq: string) => marks.find((m) => m.from === sq || m.to === sq)

  const tap = (sq: string) => {
    if (disabled) return
    const piece = game.get(sq as Square)
    if (selected && targets.has(sq)) {
      const san = targets.get(sq)!
      setSelected(null)
      onMove?.({ from: selected, to: sq, san })
      return
    }
    setSelected(piece && piece.color === turn ? (selected === sq ? null : sq) : null)
  }

  return (
    <div
      data-interactive=""
      role="grid"
      aria-label={`Chess board, ${turn === "w" ? "White" : "Black"} to move`}
      className={cn("grid aspect-square w-full touch-manipulation select-none grid-cols-8 grid-rows-8 overflow-hidden rounded-xl shadow-[0_12px_40px_rgba(0,0,0,0.35)]", className)}
    >
      {ranks.map((r) =>
        cols.map((c) => {
          const sq = `${FILES[c]}${8 - r}`
          const piece = rows[r][c]
          const dark = (r + c) % 2 === 1
          const mark = markAt(sq)
          const isTarget = targets.has(sq)
          const label = `${sq}${piece ? `, ${piece.color === "w" ? "white" : "black"} ${NAMES[piece.type as PieceType]}` : ""}${isTarget ? ", move here" : ""}`
          return (
            <button
              key={sq}
              type="button"
              role="gridcell"
              aria-label={label}
              aria-pressed={selected === sq}
              disabled={disabled}
              onClick={() => tap(sq)}
              className="relative flex min-h-0 min-w-0 items-center justify-center outline-none focus-visible:z-10 focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[#FFC20E] disabled:cursor-default"
              style={{ background: dark ? "#3F7D58" : "#EFE6CC" }}
            >
              {mark && <span className="absolute inset-0" style={{ background: TONE[mark.tone] }} />}
              {selected === sq && <span className="absolute inset-0 bg-[#FFC20E]/70" />}
              {c === cols[0] && (
                <span className="absolute left-1.5 top-1 text-[9px] leading-none font-bold" style={{ color: dark ? "#EFE6CC" : "#3F7D58" }}>
                  {8 - r}
                </span>
              )}
              {r === ranks[7] && (
                <span className="absolute bottom-1 right-1.5 text-[9px] leading-none font-bold" style={{ color: dark ? "#EFE6CC" : "#3F7D58" }}>
                  {FILES[c]}
                </span>
              )}
              {piece && <Piece type={piece.type as PieceType} color={piece.color} className="relative z-[1] h-[88%] w-[88%]" />}
              {isTarget && (
                <span
                  className={cn("absolute z-[2] rounded-full", piece ? "inset-[6%] border-[3px] border-black/45" : "size-[30%] bg-black/35")}
                />
              )}
            </button>
          )
        }),
      )}
    </div>
  )
}
