import type { ChessWrapData, EndMethod, OpeningStats } from "@/lib/types"
import { isKnownOpening } from "@/lib/openings"
import { bestAndWorstOpenings, coachPlan, formatDate, formatHours, personaFor, tcName, type ChapterId } from "@/lib/review"
import { nearestBot, playBotUrl, strongestFreeBot } from "@/lib/hamduk"
import { mainRatingStats } from "@/lib/wrap-selectors"
import { RatingChart, MonthlyChart } from "./charts"
import { Bars, Columns, Donut, GameLink, Heatmap, Note, Stat, StatGrid, SubHeading, Table, WdlBar, fmt, pctText } from "./blocks"

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
const ENDING_LABEL: Record<EndMethod, string> = {
  checkmate: "Checkmate",
  resignation: "Resignation",
  timeout: "On time",
  abandoned: "Abandoned",
  stalemate: "Stalemate",
  repetition: "Repetition",
  agreement: "Agreement",
  insufficient: "Insufficient material",
  "fifty-move": "50-move rule",
  "timeout-vs-insufficient": "Timeout vs insufficient",
  other: "Other",
}
const ECO_LABEL = { A: "A · Flank", B: "B · Semi-open", C: "C · Open games", D: "D · Closed", E: "E · Indian" } as const

const hasClock = (d: ChessWrapData) => d.timeOnBoard.measuredGames >= d.player.totalGames * 0.5 && d.timeOnBoard.totalSec > 0
const link = (d: ChessWrapData, url?: string) => (d.isDemo ? undefined : url || undefined)

function Overview({ data }: { data: ChessWrapData }) {
  const p = data.player
  const a = data.activityStats
  return (
    <>
      <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
        <Donut wins={p.wins} draws={p.draws} losses={p.losses} />
        <StatGrid cols={3}>
          <Stat value={fmt(p.totalGames)} label="Games" />
          <Stat value={`${fmt(p.wins)}–${fmt(p.draws)}–${fmt(p.losses)}`} label="Won, drawn, lost" />
          <Stat value={pctText(p.winRate)} label="Win rate" />
          {hasClock(data) && <Stat value={formatHours(data.timeOnBoard.totalSec)} label="On the clock" hint={`Measured over ${fmt(data.timeOnBoard.measuredGames)} games`} />}
          {data.coverage.hasPgn && a.totalMovesPlayed > 0 && <Stat value={fmt(a.totalMovesPlayed)} label="Moves played" />}
          {(p.activeDays ?? 0) > 0 && <Stat value={fmt(p.activeDays!)} label="Days at the board" />}
          {(p.longestStreakDays ?? 0) > 1 && <Stat value={fmt(p.longestStreakDays!)} label="Longest daily streak" />}
          {a.ratedGames + a.casualGames > 0 && <Stat value={`${fmt(a.ratedGames)} / ${fmt(a.casualGames)}`} label="Rated / casual" />}
        </StatGrid>
      </div>
    </>
  )
}

function Rating({ data }: { data: ChessWrapData }) {
  const rows = data.ratingByTimeControl.filter((r) => r.games > 0 && r.start > 0)
  const a = data.activityStats
  return (
    <>
      <RatingChart data={data} />
      <SubHeading>Every time control</SubHeading>
      <Table
        caption="Rating per time control"
        head={["", "Start", "End", "Peak", "Low", "Best game", "Worst game"]}
        rows={rows.map((r) => [
          tcName(data, r.timeControl),
          fmt(r.start),
          fmt(r.end),
          <span key="p">
            {fmt(r.peak)} <span className="text-xs text-black/70">{formatDate(r.peakDate)}</span>
          </span>,
          fmt(r.low),
          r.biggestGain > 0 ? `+${fmt(r.biggestGain)}` : "–",
          r.biggestLoss < 0 ? `−${fmt(-r.biggestLoss)}` : r.biggestLoss > 0 ? `−${fmt(r.biggestLoss)}` : "–",
        ])}
      />
      {(a.bestWeek || a.worstWeek) && (
        <>
          <SubHeading>Best and worst weeks</SubHeading>
          <StatGrid cols={2}>
            {a.bestWeek && <Stat value={pctText(a.bestWeek.winRate)} label={`Week of ${formatDate(a.bestWeek.weekStart)}`} hint={`${a.bestWeek.games} games, your best week`} />}
            {a.worstWeek && <Stat value={pctText(a.worstWeek.winRate)} label={`Week of ${formatDate(a.worstWeek.weekStart)}`} hint={`${a.worstWeek.games} games, your toughest week`} />}
          </StatGrid>
        </>
      )}
    </>
  )
}

function Activity({ data }: { data: ChessWrapData }) {
  const h = data.playHabits
  const a = data.activityStats
  const hours = Array.from({ length: 24 }, (_, i) => h.hourlyDistribution.find((x) => x.hour === i)?.games ?? 0)
  const days = DAYS.map((d) => h.dayOfWeekDistribution.find((x) => x.day === d)?.games ?? 0)
  const busiest = a.mostActiveDay
  return (
    <>
      {data.coverage.source === "full-season" && data.dailyActivity.length > 0 && <Heatmap days={data.dailyActivity} year={data.year} />}
      <SubHeading>Games per month</SubHeading>
      <MonthlyChart data={data} />
      <div className="mt-8 grid gap-8 md:grid-cols-2">
        <div>
          <SubHeading>Hour of day</SubHeading>
          <Columns values={hours} labels={hours.map((_, i) => `${i}:00`)} highlight={(i) => i >= 20 || i < 6} label="Games by hour of day; evening hours highlighted" />
        </div>
        <div>
          <SubHeading>Day of week</SubHeading>
          <Columns values={days} labels={DAYS.map((d) => d.slice(0, 3))} highlight={(i) => i >= 5} label="Games by day of week; weekend highlighted" />
        </div>
      </div>
      <SubHeading>Moments</SubHeading>
      <StatGrid cols={3}>
        {busiest && busiest.games > 1 && <Stat value={fmt(busiest.games)} label={`Games on ${formatDate(busiest.date, { day: "numeric", month: "long" })}`} hint="Your busiest day" />}
        {a.quietestMonth && data.coverage.source === "full-season" && <Stat value={fmt(a.quietestMonthGames)} label={`Games in ${a.quietestMonth.split(" ")[0]}`} hint="Your quietest month" />}
        {a.milestoneGames.map((m) => (
          <Stat key={m.milestone} value={formatDate(m.date)} label={`Game number ${fmt(m.milestone)}`} />
        ))}
      </StatGrid>
    </>
  )
}

function TimeControls({ data }: { data: ChessWrapData }) {
  const details = new Map((data.timeControlDetails ?? []).map((d) => [d.timeControl, d]))
  const rows = [...data.timeControlBreakdown].filter((t) => t.games > 0).sort((a, b) => b.games - a.games)
  const peaks = new Map(data.ratingByTimeControl.map((r) => [r.timeControl, r.peak]))
  return (
    <Table
      caption="Results per time control"
      head={["", "Games", "W–D–L", "Win %", "Avg rating", "Peak", "Avg moves", "Time"]}
      rows={rows.map((t) => {
        const d = details.get(t.timeControl)
        return [
          tcName(data, t.timeControl),
          fmt(t.games),
          `${t.wins}–${t.draws}–${t.losses}`,
          pctText(t.winRate),
          t.averageRating > 0 ? fmt(t.averageRating) : "–",
          peaks.get(t.timeControl) ? fmt(peaks.get(t.timeControl)!) : "–",
          d?.avgMoves ? fmt(d.avgMoves) : "–",
          d && d.measuredGames >= t.games * 0.5 && d.totalSec > 0 ? formatHours(d.totalSec) : "–",
        ]
      })}
    />
  )
}

function OpeningList({ title, rows }: { title: string; rows: OpeningStats[] }) {
  if (!rows.length) return null
  return (
    <div>
      <SubHeading>{title}</SubHeading>
      <ol className="space-y-3">
        {rows.map((o, i) => (
          <li key={o.name} className="grid grid-cols-[1.5rem_1fr] gap-2">
            <span className="font-display font-extrabold">{i + 1}</span>
            <div className="min-w-0">
              <div className="flex justify-between gap-2 text-sm">
                <span className="truncate font-bold">{o.name}</span>
                <span className="shrink-0 tabular-nums">
                  {fmt(o.games)} · {pctText(o.winRate)}
                </span>
              </div>
              <WdlBar wins={o.wins} draws={o.draws} losses={o.losses} className="mt-1" />
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}

function Openings({ data }: { data: ChessWrapData }) {
  const known = (list: OpeningStats[]) => list.filter((o) => isKnownOpening(o.name))
  const byColor = data.openingsByColor
  const { best, worst } = bestAndWorstOpenings(data)
  const g = data.gambitStats
  const eco = data.ecoSpread
  const ecoTotal = eco ? Object.values(eco).reduce((s, n) => s + n, 0) : 0
  return (
    <>
      {byColor ? (
        <div className="grid gap-x-10 md:grid-cols-2">
          <OpeningList title="As White" rows={known(byColor.white)} />
          <OpeningList title="As Black" rows={known(byColor.black)} />
        </div>
      ) : (
        <OpeningList title="Your openings" rows={known(data.openingFamilies).slice(0, 10)} />
      )}

      {(best || worst) && (
        <>
          <SubHeading>Best and worst (5+ games)</SubHeading>
          <StatGrid cols={2}>
            {best && <Stat value={pctText(best.winRate)} label={best.name} hint={`Best: ${fmt(best.games)} games`} />}
            {worst && <Stat value={pctText(worst.winRate)} label={worst.name} hint={`Toughest: ${fmt(worst.games)} games`} />}
          </StatGrid>
        </>
      )}

      {data.firstMoveStats.length > 0 && (
        <>
          <SubHeading>Your first move as White</SubHeading>
          <Bars rows={data.firstMoveStats.slice(0, 6).map((m) => ({ label: `1. ${m.move}`, value: m.games, display: `${fmt(m.games)} · ${pctText(m.winRate)} won` }))} />
        </>
      )}

      <div className="mt-2 grid gap-x-10 md:grid-cols-2">
        {g.games > 0 && (
          <div>
            <SubHeading>Gambits</SubHeading>
            <StatGrid cols={2}>
              <Stat value={fmt(g.games)} label="Gambit games" hint={`${fmt(g.accepted)} accepted, ${fmt(g.declined)} declined`} />
              <Stat value={pctText(g.winRate)} label="Won" />
            </StatGrid>
          </div>
        )}
        {eco && ecoTotal > 0 && (
          <div>
            <SubHeading>Opening families (ECO)</SubHeading>
            <Bars rows={(Object.keys(ECO_LABEL) as (keyof typeof ECO_LABEL)[]).map((k) => ({ label: ECO_LABEL[k], value: eco[k], display: pctText((eco[k] / ecoTotal) * 100) }))} />
          </div>
        )}
      </div>
    </>
  )
}

function Colours({ data }: { data: ChessWrapData }) {
  return (
    <div className="grid gap-8 md:grid-cols-2">
      {data.colorStats
        .filter((c) => c.games > 0)
        .map((c) => (
          <div key={c.color} className="rounded-2xl border-2 border-black p-5" style={{ background: c.color === "white" ? "#FFFFFF" : "#111111", color: c.color === "white" ? "#111" : "#FFFDF5" }}>
            <p className="text-lg font-bold">As {c.color === "white" ? "White" : "Black"}</p>
            <p className="font-display mt-2 text-4xl font-extrabold">{pctText(c.winRate)}</p>
            <p className="text-sm">
              {fmt(c.games)} games · {c.wins}–{c.draws}–{c.losses}
            </p>
            <WdlBar wins={c.wins} draws={c.draws} losses={c.losses} className="mt-3 bg-white/20" />
          </div>
        ))}
    </div>
  )
}

function Opponents({ data }: { data: ChessWrapData }) {
  const r = data.rivalryStats
  const rec = (x: { wins: number; draws: number; losses: number }) => `${x.wins}–${x.draws}–${x.losses}`
  return (
    <>
      <StatGrid cols={3}>
        {r.rival && <Stat value={r.rival.name} label="Rival" hint={`${r.rival.games} games, ${rec(r.rival)}`} />}
        {r.nemesis && <Stat value={r.nemesis.name} label="Nemesis" hint={`${r.nemesis.games} games, ${rec(r.nemesis)}`} />}
        {r.favoriteVictim && <Stat value={r.favoriteVictim.name} label="Favourite opponent" hint={`${r.favoriteVictim.games} games, ${rec(r.favoriteVictim)}`} />}
        {r.highestRatedOpponentFaced && <Stat value={fmt(r.highestRatedOpponentFaced.rating)} label="Highest rated faced" hint={r.highestRatedOpponentFaced.name} />}
        {r.highestRatedOpponentBeaten && <Stat value={fmt(r.highestRatedOpponentBeaten.rating)} label="Highest rated beaten" hint={r.highestRatedOpponentBeaten.name} />}
        {r.biggestUpsetWin && <Stat value={`+${fmt(r.biggestUpsetWin.ratingGap)}`} label="Biggest upset win" hint={`Beat ${r.biggestUpsetWin.opponent} (${fmt(r.biggestUpsetWin.opponentRating)})`} />}
        {r.biggestUpsetLoss && <Stat value={`−${fmt(Math.abs(r.biggestUpsetLoss.ratingGap))}`} label="Biggest upset loss" hint={`Lost to ${r.biggestUpsetLoss.opponent} (${fmt(r.biggestUpsetLoss.opponentRating)})`} />}
        {(data.player.uniqueOpponents ?? 0) > 0 && <Stat value={fmt(data.player.uniqueOpponents!)} label="Different opponents" />}
        {r.revengeWins > 0 && <Stat value={fmt(r.revengeWins)} label="Revenge wins" hint="Beat someone right after losing to them" />}
      </StatGrid>
      {data.topOpponents && data.topOpponents.length > 1 && (
        <>
          <SubHeading>Most played</SubHeading>
          <Table caption="Most played opponents" head={["", "Games", "W–D–L"]} rows={data.topOpponents.map((o) => [o.name, fmt(o.games), rec(o)])} />
        </>
      )}
    </>
  )
}

function GameQuality({ data }: { data: ChessWrapData }) {
  const q = data.playstyle
  const real = q.realAccuracyGames ?? 0
  const engine = Math.max(0, (q.gamesAnalyzed ?? 0) - real)
  const source = data.player.platform === "lichess" ? "Lichess computer analysis" : "Chess.com Game Review"
  return (
    <>
      {engine > 0 && (
        <>
          <p className="mb-4 text-sm font-bold">
            Estimated by Stockfish from a sample of {fmt(engine)} games{real > 0 ? `, plus ${fmt(real)} games the platform already analysed` : ""}. Error counts are scaled up to the whole year.
          </p>
          <StatGrid cols={4}>
            {(q.averageAccuracy ?? 0) > 0 && <Stat value={pctText(q.averageAccuracy!)} label="Accuracy (estimated)" />}
            {(q.averageACPL ?? 0) > 0 && <Stat value={fmt(q.averageACPL!)} label="Average centipawn loss" hint="Lower is better" />}
            <Stat value={fmt(q.totalBlunders ?? 0)} label="Blunders (estimated)" />
            <Stat value={fmt(q.totalMistakes ?? 0)} label="Mistakes (estimated)" />
            <Stat value={fmt(q.totalInaccuracies ?? 0)} label="Inaccuracies (estimated)" />
          </StatGrid>
        </>
      )}
      {real > 0 && q.realAccuracyAverage != null && (
        <>
          <SubHeading>{source}</SubHeading>
          <Stat value={pctText(q.realAccuracyAverage)} label="Average accuracy" hint={`The platform's own numbers, from ${fmt(real)} analysed games`} />
        </>
      )}
    </>
  )
}

function EndingsTable({ data }: { data: ChessWrapData }) {
  const methods = (Object.keys(ENDING_LABEL) as EndMethod[]).filter(
    (m) => (data.endings.wins[m] ?? 0) + (data.endings.losses[m] ?? 0) + (data.endings.draws[m] ?? 0) > 0,
  )
  if (!methods.length) return null
  return (
    <>
      <SubHeading>How your games ended</SubHeading>
      <Table
        caption="Game endings by result"
        head={["", "Wins", "Losses", "Draws"]}
        rows={methods.map((m) => [ENDING_LABEL[m], fmt(data.endings.wins[m] ?? 0), fmt(data.endings.losses[m] ?? 0), fmt(data.endings.draws[m] ?? 0)])}
      />
    </>
  )
}

function Tactics({ data }: { data: ChessWrapData }) {
  const t = data.tacticalStats
  const castled = t.kingsideCastles + t.queensideCastles
  return (
    <>
      {data.coverage.hasPgn && (
        <StatGrid cols={4}>
          <Stat value={fmt(t.totalPiecesCaptured)} label="Pieces captured" />
          <Stat value={fmt(t.totalChecksDelivered)} label="Checks given" />
          {t.fastestCheckmate && <Stat value={`${t.fastestCheckmate.moves} moves`} label="Fastest checkmate" />}
          {castled > 0 && <Stat value={pctText((t.kingsideCastles / castled) * 100)} label="Castled kingside" hint={`${fmt(t.queensideCastles)} queenside`} />}
          {t.avgCastlingMove != null && <Stat value={`Move ${Math.round(t.avgCastlingMove)}`} label="Average castling move" />}
          <Stat value={fmt(t.uncastledGames)} label="Games without castling" />
          <Stat value={fmt(t.enPassantCaptures)} label="En passant captures" />
          <Stat value={fmt(t.underpromotions)} label="Underpromotions" />
          <Stat
            value={`${fmt(t.missedMateInOneByUser)} / ${fmt(t.missedMateInOneByOpponent)}`}
            label="Missed mate in one: you / them"
            hint={t.missedMateGamesChecked ? `Checked in your last ${fmt(t.missedMateGamesChecked)} games` : undefined}
          />
        </StatGrid>
      )}
      <EndingsTable data={data} />
    </>
  )
}

function Highlights({ data }: { data: ChessWrapData }) {
  const title: Record<string, string> = { best: "Best win", fastest: "Fastest win", longest: "Longest game", worst: "Toughest loss", brilliant: "Brilliant game", most_moves: "Most moves", most_time: "Longest on the clock" }
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {data.highlights.map((h) => {
        const g = h.game
        const opp = g.userColor === "white" ? g.black : g.white
        return (
          <li key={h.type} className="rounded-2xl border-2 border-black p-5">
            <p className="text-sm font-bold">{title[h.type] ?? h.type}</p>
            <p className="mt-1 text-lg">{h.reason}</p>
            <p className="mt-2 text-sm text-black/70">
              vs {opp}
              {g.opponentRating > 0 ? ` (${fmt(g.opponentRating)})` : ""} · {formatDate(g.date, { day: "numeric", month: "long" })}
            </p>
            {link(data, g.gameUrl) && (
              <p className="mt-3">
                <GameLink href={link(data, g.gameUrl)}>View the game</GameLink>
              </p>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function Badges({ data }: { data: ChessWrapData }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
      {data.achievements.map((a) => (
        <li key={a.title} className="rounded-2xl bg-[#FFC20E] p-5 text-black print:[print-color-adjust:exact]">
          <p className="font-display text-xl font-extrabold">{a.title}</p>
          <p className="text-sm">{a.description}</p>
          <p className="mt-2 text-xs font-bold">Earned {formatDate(a.earnedAt, { day: "numeric", month: "long" })}</p>
        </li>
      ))}
    </ul>
  )
}

function Coach({ data }: { data: ChessWrapData }) {
  const plan = coachPlan(data)
  const persona = personaFor(data)
  const rating = mainRatingStats(data)?.end || data.player.currentRating
  const bot = rating ? nearestBot(rating) : strongestFreeBot()
  const sparring = bot.tier === "plus" ? strongestFreeBot() : bot
  const note = data.isDemo ? undefined : data.coachNote
  return (
    <>
      {note && (
        <figure className="mb-8 rounded-2xl bg-[#9E1B4F] p-5 text-white print:[print-color-adjust:exact]">
          <p className="font-display text-2xl font-extrabold leading-tight">{note.headline}</p>
          <ol className="mt-4 list-decimal space-y-2 pl-5">
            {note.lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ol>
          <figcaption className="mt-4 text-sm text-white/85">Coach&apos;s take, written by AI from your numbers.</figcaption>
        </figure>
      )}
      <p className="text-lg">
        <span className="font-bold">{persona.name}.</span> {persona.tagline}
      </p>
      <p className="mt-1 text-sm text-black/70">Why: {persona.reason}</p>

      <SubHeading>Your plan for {data.year + 1}</SubHeading>
      <ol className="space-y-4">
        {plan.map((item, i) => (
          <li key={item.title} className="grid grid-cols-[2rem_1fr] gap-3">
            <span className="font-display text-2xl font-extrabold">{i + 1}</span>
            <div>
              <p className="text-lg font-bold">{item.title}</p>
              <p>{item.why}</p>
              <a href={item.href} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block font-bold text-[#1D2A6E] underline underline-offset-4 hover:no-underline">
                {item.action} on Hamduk Chess
              </a>
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-8 rounded-2xl bg-[#008751] p-5 text-white print:[print-color-adjust:exact]">
        <p className="text-lg font-bold">Sparring partner: {sparring.name} ({sparring.rating})</p>
        <p className="mt-1">{sparring.hometown}. {sparring.catchphrase}. Free, no sign-up.</p>
        <a href={playBotUrl(sparring, "coach_plan")} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex min-h-12 items-center rounded-full bg-white px-6 font-bold text-[#006B40] print:hidden">
          Play {sparring.name}
        </a>
      </div>
    </>
  )
}

export const CHAPTER_BODY: Record<ChapterId, (props: { data: ChessWrapData }) => React.JSX.Element | null> = {
  overview: Overview,
  rating: Rating,
  activity: Activity,
  "time-controls": TimeControls,
  openings: Openings,
  colours: Colours,
  opponents: Opponents,
  "game-quality": GameQuality,
  tactics: Tactics,
  highlights: Highlights,
  badges: Badges,
  coach: Coach,
}

export { Note }
