import { Suspense } from "react"
import { WrapApp } from "@/components/wrap-app"

// WrapApp reads ?id= (old share links) with useSearchParams, which needs a Suspense boundary on a prerendered page.
export default function Page() {
  return (
    <Suspense fallback={null}>
      <WrapApp />
    </Suspense>
  )
}
