import type { Metadata } from "next"
import { DemoWrap } from "./demo-wrap"

export const metadata: Metadata = {
  title: "Sample wrap · Hamduk Chess Wrap 2026",
  description: "See what a Chess Wrap looks like, built from a made-up player's year.",
}

export default function DemoPage() {
  return <DemoWrap />
}
