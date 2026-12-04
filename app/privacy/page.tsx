import type { Metadata } from "next"
import { LegalPage, CONTACT } from "@/components/legal-page"

export const metadata: Metadata = { title: "Privacy Policy · Hamduk Chess Wrap" }

export default function PrivacyPolicy() {
  return (
    <LegalPage title="Privacy Policy" updated="4 December 2026">
      <section>
        <h2>The short version</h2>
        <p>
          You type a username; we read that player&apos;s public games and build a wrap. There are no accounts and we never ask
          for a password. A wrap is saved only so it can be shared, behind a long random link that isn&apos;t listed anywhere.
        </p>
      </section>
      <section>
        <h2>1. What we read</h2>
        <ul>
          <li>
            <strong>Chess.com and Lichess:</strong> the player&apos;s public games for the year, from each site&apos;s public API.
          </li>
          <li>
            <strong>Hamduk Chess:</strong> the player&apos;s public profile (rating, rank, totals) and their finished public
            games against people for the year. Bot games are never included.
          </li>
        </ul>
        <p>These are games anyone can already see on those sites. We only read what&apos;s needed to build the wrap.</p>
      </section>
      <section>
        <h2>2. What we save</h2>
        <p>
          When a wrap is made, we save its results (the numbers, charts and highlights shown in the wrap, plus the username and
          platform) in our database, Supabase, so the share link works. We don&apos;t save the full games.
        </p>
        <p>
          A saved wrap can only be opened by someone who has its link. Wraps can&apos;t be searched or listed, and share pages
          ask search engines not to index them.
        </p>
      </section>
      <section>
        <h2>3. What happens on your device, and the AI coach</h2>
        <p>
          The wrap is built in your browser. The game-quality estimates come from the Stockfish chess engine, which also runs on
          your device.
        </p>
        <p>
          The &quot;Coach&apos;s take&quot; card is written by an AI model, Google&apos;s Gemini. Google may use what we send it
          to improve its services. That&apos;s why we send only the season&apos;s summary numbers: games, results, ratings, opening families,
          habits such as the share of games played at night, and the chess personality. We don&apos;t send any username
          (yours or your opponents&apos;), the moves of any game, or links. The note is saved with the wrap so the share link
          shows the same text.
        </p>
      </section>
      <section>
        <h2>4. Analytics</h2>
        <p>
          We use Vercel Web Analytics to count page views and a few anonymous events (for example &quot;wrap made&quot;, &quot;card
          shared&quot;, &quot;link to Hamduk Chess clicked&quot;). It uses no cookies and doesn&apos;t identify you.
        </p>
      </section>
      <section>
        <h2>5. Links to Hamduk Chess</h2>
        <p>
          Some buttons lead to play.chess.hamduk.com.ng. Those links carry a tag saying they came from the wrap, so we know
          which buttons help. Hamduk Chess has its own privacy policy.
        </p>
      </section>
      <section>
        <h2>6. Deleting a wrap</h2>
        <p>
          Want a saved wrap removed? Email <a href={`mailto:${CONTACT}`}>{CONTACT}</a> with its link (it looks like
          wrap.chess.hamduk.com.ng/w/…) and we&apos;ll delete it. Parents and guardians can ask the same for a child&apos;s wrap.
        </p>
      </section>
      <section>
        <h2>7. Contact</h2>
        <p>
          Questions about your data: <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
        </p>
      </section>
    </LegalPage>
  )
}
