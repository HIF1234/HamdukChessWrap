import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { SharedWrap } from "@/components/shared-wrap"
import { loadSavedWrap, shareMeta } from "@/lib/wrap-server"

type Props = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const wrap = await loadSavedWrap((await params).id)
  if (!wrap) return { title: "Wrap not found · Hamduk Chess Wrap", robots: { index: false } }
  const { title, description } = shareMeta(wrap.data)
  const reviewTitle = title.replace("Chess Wrap", "Year in Review")
  return {
    title: reviewTitle,
    description,
    robots: { index: false, follow: true },
    // Same preview card as the Wrap.
    openGraph: { title: reviewTitle, description, type: "website", url: `/w/${wrap.id}/review`, images: [`/w/${wrap.id}/opengraph-image`] },
    twitter: { card: "summary_large_image", title: reviewTitle, description, images: [`/w/${wrap.id}/opengraph-image`] },
  }
}

export default async function SharedReviewPage({ params }: Props) {
  const wrap = await loadSavedWrap((await params).id)
  if (!wrap) notFound()
  return <SharedWrap id={wrap.id} raw={wrap.raw} initialView="review" />
}
