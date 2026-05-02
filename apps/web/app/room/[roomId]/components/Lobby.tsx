'use client'

import { useState } from 'react'

interface Props {
  roomId: string
  onJoin: (displayName: string) => void
}

// Phase 1 임시 lobby. Phase 5에서 NextAuth 세션 사용으로 교체.
export function Lobby({ roomId, onJoin }: Props) {
  const [name, setName] = useState('')

  const handleSubmit = (e: React.FormEvent): void => {
    e.preventDefault()
    const trimmed = name.trim()
    if (trimmed.length === 0) return
    onJoin(trimmed)
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-8 shadow-xl"
      >
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-semibold tracking-tight">회의 입장</h1>
          <p className="mt-1 text-sm text-zinc-400">
            룸: <span className="font-mono text-zinc-300">{roomId}</span>
          </p>
        </div>

        <label htmlFor="display-name" className="mb-2 block text-sm font-medium text-zinc-300">
          이름
        </label>
        <input
          id="display-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
          required
          minLength={1}
          maxLength={30}
          placeholder="회의에서 표시될 이름"
          className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-4 py-2.5 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/40"
        />

        <button
          type="submit"
          disabled={name.trim().length === 0}
          className="mt-6 w-full rounded-lg bg-primary px-4 py-2.5 font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          입장
        </button>

        <p className="mt-4 text-center text-xs text-zinc-500">
          입장 시 카메라/마이크 권한을 요청합니다.
        </p>
      </form>
    </main>
  )
}
