import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { SharedWrap } from "@/components/shared-wrap"
import { loadSavedWrap, shareMeta } from "@/lib/wrap-server"

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ view?: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const wrap = await loadSavedWrap((await params).id)
  if (!wrap) return { title: "Wrap not found · Hamduk Chess Wrap", robots: { index: false } }
  const { title, description } = shareMeta(wrap.data)
  return {
    title,
    description,
    // Players share their own wraps; search engines don't need to list them.
    robots: { index: false, follow: true },
    openGraph: { title, description, type: "website", url: `/w/${wrap.id}` },
    twitter: { card: "summary_large_image", title, description },
  }
}

export default async function SharedWrapPage({ params, searchParams }: Props) {
  const wrap = await loadSavedWrap((await params).id)
  if (!wrap) notFound()
  const view = (await searchParams).view === "review" ? "review" : "story"
  return <SharedWrap id={wrap.id} raw={wrap.raw} initialView={view} />
}
