"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import type { ChessWrapData } from "@/lib/types"
import { loadDemoWrap } from "@/lib/demo"
import { StoryPlayer } from "@/components/wrap/story-player"
import { WrapPreview } from "@/components/wrap-preview"
import { track } from "@/lib/analytics"

export function DemoWrap() {
  const router = useRouter()
  const [data, setData] = useState<ChessWrapData | null>(null)
  const [review, setReview] = useState(false)

  useEffect(() => {
    loadDemoWrap().then(setData)
  }, [])

  if (!data) return <main className="fixed inset-0 bg-[#FFC20E]" aria-busy="true" />
  if (review) return <WrapPreview data={data} shareId={null} wrapMode="comprehensive" onReset={() => setReview(false)} />
  return <StoryPlayer data={data} shareId={null} shareState="ready" onClose={() => router.push("/")} onOpenReview={() => {
        track("review_opened", { demo: true })
        setReview(true)
      }} />
}
