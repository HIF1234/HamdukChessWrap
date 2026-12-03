import Link from "next/link"
import type { ReactNode } from "react"

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <main className="mx-auto min-h-screen max-w-3xl bg-background p-6 font-sans text-foreground md:p-16">
      <Link href="/" className="mb-8 inline-block font-bold text-primary underline-offset-4 hover:underline">
        ← Back to Hamduk Chess Wrap
      </Link>
      <h1 className="mb-2 text-4xl font-black tracking-tight">{title}</h1>
      <p className="mb-10 text-muted-foreground">Last updated: {updated}</p>
      <div className="space-y-8 leading-relaxed text-muted-foreground [&_a]:text-primary [&_a]:underline [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-foreground [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1">
        {children}
      </div>
    </main>
  )
}

export const CONTACT = "info.chess@hamduk.com.ng"
