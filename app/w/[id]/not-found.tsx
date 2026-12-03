import Link from "next/link"

export default function WrapNotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-[#1D2A6E] px-6 text-center text-[#FFFDF5]">
      <p className="text-base font-bold">Hamduk Chess Wrap</p>
      <h1 className="font-display text-4xl font-extrabold md:text-6xl" style={{ fontStretch: "110%" }}>
        We can&apos;t find that wrap
      </h1>
      <p className="max-w-md text-lg">The link may be cut off or mistyped. Ask whoever sent it to share it again, or make your own in a minute.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link href="/" className="inline-flex min-h-12 items-center rounded-full bg-[#FFC20E] px-6 font-bold text-black">
          Make my wrap
        </Link>
        <Link href="/w/demo" className="inline-flex min-h-12 items-center rounded-full border-2 border-[#FFFDF5] px-6 font-bold">
          See a sample
        </Link>
      </div>
    </main>
  )
}
