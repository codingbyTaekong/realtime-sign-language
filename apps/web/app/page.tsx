import Link from 'next/link'

export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-8 px-4">
      <div className="text-center">
        <h1 className="text-4xl font-bold tracking-tight">sfu-mediapipe</h1>
        <p className="mt-3 text-zinc-400">
          수화 번역을 지원하는 N:M 화상회의
        </p>
      </div>

      <div className="flex flex-col gap-3 text-sm text-zinc-500">
        <span>Phase 1 — 셋업 진행 중</span>
        <Link
          href="/room/demo"
          className="rounded-lg bg-primary px-4 py-2 text-center text-primary-foreground transition-colors hover:bg-primary/90"
        >
          데모 룸 입장
        </Link>
      </div>
    </main>
  )
}
