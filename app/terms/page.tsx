import type { Metadata } from "next"
import { LegalPage, CONTACT } from "@/components/legal-page"

export const metadata: Metadata = { title: "Terms of Service · Hamduk Chess Wrap" }

export default function TermsOfService() {
  return (
    <LegalPage title="Terms of Service" updated="4 December 2026">
      <section>
        <h2>1. Using the wrap</h2>
        <p>
          Hamduk Chess Wrap is a free service from Hamduk Chess. By using it you agree to these terms. You can make a wrap for
          any public username, but please don&apos;t use wraps to mock, harass or embarrass other players.
        </p>
      </section>
      <section>
        <h2>2. Coach mode and roast mode</h2>
        <p>
          You choose how your wrap talks to you. Coach mode is encouraging; roast mode teases your chess habits, like friendly
          banter at a chess club. Roast mode is about the games only, never about the person.
        </p>
        <p>
          The wrap doesn&apos;t know or ask your age, school or anything else about you. It only checks that the username exists
          on Chess.com, Lichess or Hamduk Chess, then reads that account&apos;s public games. Every account is treated the same
          way, and both modes are open to everyone. If you don&apos;t enjoy being roasted, pick coach mode.
        </p>
      </section>
      <section>
        <h2>3. Where the numbers come from</h2>
        <p>
          Wraps are built from public data on Chess.com, Lichess and Hamduk Chess. If a platform&apos;s data is wrong or
          incomplete, the wrap will be too. Accuracy, blunder and mistake figures are estimates from a sample of games checked
          by a chess engine on your device, not official ratings of your play.
        </p>
      </section>
      <section>
        <h2>4. Not affiliated</h2>
        <p>
          Hamduk Chess Wrap is not made by, endorsed by or connected to Chess.com or Lichess. Their names are used only to say
          where the games come from.
        </p>
      </section>
      <section>
        <h2>5. Sharing</h2>
        <p>
          Anyone with a wrap&apos;s link can open it. Only share it with people you&apos;re happy to show. To have a saved wrap
          deleted, see the <a href="/privacy">Privacy Policy</a>.
        </p>
      </section>
      <section>
        <h2>6. Changes and availability</h2>
        <p>
          We may change or pause the service, and update these terms. The date at the top shows the latest version. The
          service is provided as is, without guarantees.
        </p>
      </section>
      <section>
        <h2>7. Contact</h2>
        <p>
          <a href={`mailto:${CONTACT}`}>{CONTACT}</a>
        </p>
      </section>
    </LegalPage>
  )
}
