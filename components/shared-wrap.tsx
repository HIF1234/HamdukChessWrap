"use client"

import { useEffect, useMemo, useState } from "react"
import dynamic from "next/dynamic"
import { useRouter } from "next/navigation"
import { StoryPlayer } from "@/components/wrap/story-player"
import { reviveWrap } from "@/lib/wrap-store"
import { track } from "@/lib/analytics"
import { isMine } from "@/lib/mine"

const YearReview = dynamic(() => import("@/components/review/year-review").then((m) => m.YearReview), {
  ssr: false,
  loading: () => <div className="min-h-screen bg-[#FFFDF5]" aria-busy="true" />,
})

/** /w/{id} is the Wrap, /w/{id}/review the Year in Review (the old ?view=review still works). */
const isReviewPath = () =>
  window.location.pathname.endsWith("/review") || new URLSearchParams(window.location.search).get("view") === "review"

export function SharedWrap({ id, raw, initialView }: { id: string; raw: unknown; initialView: "story" | "review" }) {
  const router = useRouter()
  const data = useMemo(() => reviveWrap(raw), [raw])
  const [review, setReview] = useState(initialView === "review")
  // Decided after load: the owner's device remembers the wraps it made.
  const [audience, setAudience] = useState<"owner" | "friend" | null>(null)
  useEffect(() => setAudience(isMine(id) ? "owner" : "friend"), [id])

  useEffect(() => {
    const onPop = () => setReview(isReviewPath())
    window.addEventListener("popstate", onPop)
    return () => window.removeEventListener("popstate", onPop)
  }, [])

  const show = (next: boolean) => {
    window.history.pushState(null, "", next ? `/w/${id}/review` : `/w/${id}`)
    setReview(next)
  }

  if (review) return <YearReview data={data} shareId={id} onBack={() => show(false)} />
  if (!audience) return <div className="min-h-screen bg-[#FFC20E]" aria-busy="true" />
  return (
    <StoryPlayer
      audience={audience}
      data={data}
      shareId={id}
      shareState="ready"
      onClose={() => router.push("/")}
      onOpenReview={() => {
        track("review_opened", { demo: false })
        show(true)
      }}
    />
  )
}
