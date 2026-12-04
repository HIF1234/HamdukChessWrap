const PARTS = [
  {
    title: "The Wrap",
    body: "A 90-second story: games played, top openings, rating journey, your rival, your biggest scalp and your chess personality. Ends with a card made for WhatsApp.",
    bg: "#1D2A6E",
    fg: "#FFFFFF",
  },
  {
    title: "Year in Review",
    body: "Every number from your year in 12 chapters with charts: activity, time controls, openings as White and Black, opponents, game quality and badges. Save it as a PDF.",
    bg: "#008751",
    fg: "#FFFFFF",
  },
  {
    title: "Coach's take",
    body: "A coach's plan built from your real numbers, linked to puzzles and trainers on Hamduk Chess. Choose coach mode or roast mode, in English or Pidgin.",
    bg: "#9E1B4F",
    fg: "#FFFFFF",
  },
]

/** What's in a wrap: only things the wrap really does. */
export function FeaturesGrid() {
  return (
    <ul className="grid grid-cols-1 gap-4 md:grid-cols-3">
      {PARTS.map((p) => (
        <li key={p.title} className="rounded-3xl p-6" style={{ background: p.bg, color: p.fg }}>
          <h3 className="font-display text-3xl font-extrabold">{p.title}</h3>
          <p className="mt-3 text-base leading-relaxed">{p.body}</p>
        </li>
      ))}
    </ul>
  )
}
