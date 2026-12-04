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

describe("extras", async () => {
  const { dayPartOf } = await import("./cards")
  const demo = await loadDemoWrap()

  it("answers the time-of-day question with the busiest hour's part of the day", () => {
    expect(dayPartOf(18)).toMatch(/^Evening/) // the 6 pm case from a real player
    expect(dayPartOf(22)).toMatch(/^Night/)
    expect(dayPartOf(2)).toMatch(/^Night/)
    expect(dayPartOf(9)).toMatch(/^Morning/)
    expect(dayPartOf(13)).toMatch(/^Afternoon/)
    const when = buildCards(demo).find((c) => c.id === "when")!
    expect(when.ask!.answer).toBe(dayPartOf(demo.playHabits.mostActiveHour))
  })

  it("asks about time of day and the rival when there are real opponents to choose from", () => {
    const cards = buildCards(demo)
    const when = cards.find((c) => c.id === "when")!
    expect(when.ask?.options).toHaveLength(4)
    expect(when.ask?.options).toContain(when.ask?.answer)
    const rival = cards.find((c) => c.id === "rival")!
    if (rival.ask) {
      expect(rival.ask.options).toHaveLength(4)
      expect(new Set(rival.ask.options).size).toBe(4)
      expect(rival.ask.options).toContain(rival.ask.answer)
    }
  })

  it("tells you the right answer when you guess wrong", () => {
    const games = buildCards(demo).find((c) => c.id === "games")!
    const wrong = games.ask!.options.find((o) => o !== games.ask!.answer)!
    const html = renderToString(<CardView card={games} actions={actions({ games: wrong })} />)
    expect(html.replace(/<!-- -->/g, "")).toContain(`It was ${games.ask!.answer}`)
  })

  it("plays the mate on the board after the puzzle is solved", () => {
    const card = buildCards(demo).find((c) => c.id === "finish-it")!
    const html = renderToString(<CardView card={card} actions={actions({ "finish-it": "miss" })} />)
    expect(html).toContain("White to move") // the mate has been played: it's the other side's turn
  })

  it("tells the whole story in Pidgin when Pidgin was chosen", () => {
    const cards = buildCards({ ...demo, isDemo: false, language: "pidgin" })
    const text = (id: string) => JSON.stringify(cards.find((c) => c.id === id))
    expect(cards.every((c) => c.pidgin)).toBe(true)
    expect(text("intro")).toContain("don ready")
    expect(text("games")).toContain("siddon")
    expect(text("outro")).toContain("Na di short version")
    expect(text("personality")).toMatch(/ dey | na | di /)
    // English stays English
    expect(JSON.stringify(buildCards({ ...demo, isDemo: false }))).not.toContain("siddon")
  })
})

describe("shared links and the status video", async () => {
  const demo = { ...(await loadDemoWrap()), isDemo: false }
  const { videoScenes } = await import("./share-video")

  it("shows a friend the answers: no questions, puzzles already solved, nothing waits", () => {
    const cards = buildCards(demo, undefined, { friend: true })
    expect(cards.some((c) => c.ask)).toBe(false)
    expect(cards.some((c) => isInteractive(c))).toBe(false)
    const finish = renderToString(<CardView card={cards.find((c) => c.id === "finish-it")!} actions={actions()} />)
    expect(finish).toContain("They finished it with")
    const move = renderToString(<CardView card={cards.find((c) => c.id === "your-move")!} actions={actions()} />)
    expect(move).toContain("Their usual move")
    expect(renderToString(<CardView card={cards.find((c) => c.id === "outro")!} actions={actions()} />)).toContain("Make my wrap")
    // The owner still gets the questions
    expect(buildCards(demo).find((c) => c.id === "games")!.ask!.question).toContain("you played")
  })

  it("brings back the passport and White-or-Black cards", async () => {
    const { countryOf, tenureOf } = await import("./cards")
    expect(countryOf("NG")).toEqual({ flag: "🇳🇬", name: "Nigeria" })
    expect(countryOf("XE")).toBeNull()
    expect(countryOf(undefined)).toBeNull()
    expect(tenureOf("5y 9m")).toBe("5 years")
    expect(tenureOf("9m")).toBe("9 months")
    const cards = buildCards(demo)
    const passport = cards.find((c) => c.id === "passport")!
    expect(JSON.stringify(passport)).toContain("Nigeria")
    const colours = cards.find((c) => c.id === "colours")!
    const html = renderToString(<CardView card={colours} actions={actions({ colours: "White" })} />)
    expect(html).toMatch(/wins/)
  })

  it("makes video scenes from the story, ending with the link", () => {
    const scenes = videoScenes(buildCards(demo), demo.player.username, demo.year)
    expect(scenes.length).toBeGreaterThanOrEqual(4)
    expect(scenes[0].big).toBe(demo.player.username)
    expect(scenes.at(-1)!.url).toBe(true)
    expect(scenes.every((s) => s.big && !/undefined|NaN/.test(s.big + (s.line ?? "")))).toBe(true)
  })
})

describe("coach on the rating card", async () => {
  const demo = { ...(await loadDemoWrap()), isDemo: false }
  it("shows the coach's rating line when the note has one, and nothing otherwise", () => {
    const note = { headline: "h", lines: ["a", "b", "c"], rating: "Down a little, but you hit 1,522. 💪", mode: "coach" as const, model: "m" }
    const rating = buildCards({ ...demo, coachNote: note }).find((c) => c.id === "rating")!
    expect(renderToString(<CardView card={rating} actions={actions()} />)).toContain("you hit 1,522")
    expect(buildCards(demo).find((c) => c.id === "rating")).not.toHaveProperty("coach", expect.any(String))
  })
})
