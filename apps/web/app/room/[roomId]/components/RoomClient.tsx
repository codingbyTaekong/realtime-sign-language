'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useSFU } from '@/hooks/useSFU'
import { ControlBar } from './ControlBar'
import { Lobby } from './Lobby'
import { VideoGrid } from './VideoGrid'

interface Props {
  roomId: string
}

export function RoomClient({ roomId }: Props) {
  const [displayName, setDisplayName] = useState<string | null>(null)

  if (!displayName) {
    return <Lobby roomId={roomId} onJoin={setDisplayName} />
  }

  return <RoomSession roomId={roomId} displayName={displayName} />
}

function RoomSession({ roomId, displayName }: { roomId: string; displayName: string }) {
  const router = useRouter()
  const sfu = useSFU(roomId, displayName)

  const handleLeave = (): void => {
    sfu.leave()
    router.push('/')
  }

  if (sfu.status === 'connecting' || sfu.status === 'idle') {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <p className="text-sm text-zinc-400">연결 중…</p>
        </div>
      </div>
    )
  }

  if (sfu.status === 'error') {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 px-4 text-center">
        <h2 className="text-xl font-semibold text-danger">연결 실패</h2>
        <p className="max-w-md text-sm text-zinc-400">{sfu.error ?? 'unknown error'}</p>
        <button
          type="button"
          onClick={handleLeave}
          className="rounded-lg bg-zinc-700 px-4 py-2 text-sm hover:bg-zinc-600"
        >
          나가기
        </button>
      </div>
    )
  }

  return (
    <div className="flex h-screen flex-col">
      <header className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900 px-4 py-2">
        <div className="flex items-center gap-3">
          <span className="text-sm font-medium">룸</span>
          <span className="rounded-md bg-zinc-800 px-2 py-0.5 font-mono text-xs text-zinc-300">
            {roomId}
          </span>
        </div>
        <div className="text-xs text-zinc-400">
          {sfu.remoteStreams.size + 1}명 참여 중
        </div>
      </header>

      <main className="flex-1 overflow-hidden">
        <VideoGrid
          localStream={sfu.localStream}
          localDisplayName={displayName}
          isMicOn={sfu.isMicOn}
          isCamOn={sfu.isCamOn}
          remoteStreams={sfu.remoteStreams}
        />
      </main>

      <ControlBar
        isMicOn={sfu.isMicOn}
        isCamOn={sfu.isCamOn}
        onToggleMic={() => void sfu.toggleMic()}
        onToggleCam={() => void sfu.toggleCam()}
        onLeave={handleLeave}
      />
    </div>
  )
}
