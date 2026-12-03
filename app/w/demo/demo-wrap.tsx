"use client"

import { useEffect, useState } from "react"
import dynamic from "next/dynamic"
import { useRouter } from "next/navigation"
import type { ChessWrapData } from "@/lib/types"
import { loadDemoWrap } from "@/lib/demo"
import { StoryPlayer } from "@/components/wrap/story-player"
import { track } from "@/lib/analytics"

const YearReview = dynamic(() => import("@/components/review/year-review").then((m) => m.YearReview), {
  ssr: false,
  loading: () => <div className="min-h-screen bg-[#FFFDF5]" aria-busy="true" />,
})

const isReviewUrl = () => new URLSearchParams(window.location.search).get("view") === "review"

export function DemoWrap() {
  const router = useRouter()
  const [data, setData] = useState<ChessWrapData | null>(null)
  const [review, setReview] = useState(false)

  useEffect(() => {
    setReview(isReviewUrl())
    loadDemoWrap().then(setData)
    const onPop = () => setReview(isReviewUrl())
    window.addEventListener("popstate", onPop)
    return () => window.removeEventListener("popstate", onPop)
  }, [])

  const show = (next: boolean) => {
    history.pushState(null, "", next ? "/w/demo?view=review" : "/w/demo")
    setReview(next)
  }

  if (!data) return <main className="fixed inset-0 bg-[#FFC20E]" aria-busy="true" />
  if (review) return <YearReview data={data} shareId={null} onBack={() => show(false)} />
  return (
    <StoryPlayer
      data={data}
      shareId={null}
      shareState="ready"
      onClose={() => router.push("/")}
      onOpenReview={() => {
        track("review_opened", { demo: true })
        show(true)
      }}
    />
  )
}
