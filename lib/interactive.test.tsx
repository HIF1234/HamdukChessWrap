import { describe, expect, it } from "vitest"
import { renderToString } from "react-dom/server"
import { Chess } from "chess.js"
import { buildCards, gamesGuessOptions, openingGuessOptions } from "./cards"
import { CardView, isInteractive, type CardActions } from "@/components/wrap/card-views"
import { loadDemoWrap } from "./demo"

const noop = () => {}
const actions = (answers: Record<string, string> = {}): CardActions => ({ onShare: noop, onDownload: noop, onReplay: noop, onReview: noop, shareLabel: "Share", answers, onAnswer: noop })

describe("guess options", () => {
  it("always include the real answer, four distinct options, stable order", () => {
    for (const n of [10, 37, 503, 1284, 9999]) {
      const o = gamesGuessOptions(n, "u")
      expect(o).toHaveLength(4)
      expect(new Set(o).size).toBe(4)
      expect(o).toContain(n.toLocaleString("en-US"))
      expect(gamesGuessOptions(n, "u")).toEqual(o)
    }
    const names = openingGuessOptions(["Petrov's Defense", "Scotch Game"], "u")
    expect(names).toHaveLength(4)
    expect(names).toContain("Petrov's Defense")
  })
})

describe("interactive cards on the sample wrap", async () => {
  const demo = await loadDemoWrap()
  const cards = buildCards(demo)

  it("asks before revealing, then shows the verdict", () => {
    const games = cards.find((c) => c.id === "games")!
    expect(isInteractive(games)).toBe(true)
    const asked = renderToString(<CardView card={games} actions={actions()} />)
    expect(asked).toContain("How many games do you think you played")
    const wrong = games.ask!.options.find((o) => o !== games.ask!.answer)!
    const revealed = renderToString(<CardView card={games} actions={actions({ games: wrong })} />)
    expect(revealed).toContain(`You guessed ${wrong}`)
  })

  it("the habit and finisher positions are legal, and the mate really mates", () => {
    const habit = demo.quiz!.habit!
    const g = new Chess(habit.fen)
    expect(g.turn()).toBe(habit.color[0])
    expect(g.moves()).toContain(habit.moves[0].san)

    const f = demo.quiz!.finisher!
    const b = new Chess(f.fen)
    const [from, to] = [f.answers[0].slice(0, 2), f.answers[0].slice(2, 4)]
    b.move({ from, to, promotion: "q" })
    expect(b.isCheckmate()).toBe(true)
  })

  it("renders a board with 64 labelled squares", () => {
    const card = cards.find((c) => c.id === "your-move")!
    const html = renderToString(<CardView card={card} actions={actions()} />)
    expect(html.match(/role="gridcell"/g)).toHaveLength(64)
    expect(html).toContain("You&#x27;ve been here")
  })
})
