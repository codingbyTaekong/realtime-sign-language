'use client'

import { useEffect, useRef } from 'react'
import { MicOff, VideoOff } from 'lucide-react'
import { cn } from '@/lib/cn'

interface Props {
  stream: MediaStream | null
  displayName: string
  /** 본인 영상은 muted=true (피드백 방지) */
  muted?: boolean
  /** 원격 트랙이 paused 상태 (검은 화면 + 아바타로 fallback) */
  audioPaused?: boolean
  videoPaused?: boolean
  isLocal?: boolean
}

export function VideoTile({
  stream,
  displayName,
  muted = false,
  audioPaused = false,
  videoPaused = false,
  isLocal = false,
}: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const el = videoRef.current
    if (el && stream) {
      el.srcObject = stream
    }
  }, [stream])

  const initial = displayName.trim().charAt(0).toUpperCase() || '?'

  return (
    <div
      className={cn(
        'relative flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-zinc-800',
        isLocal && 'ring-2 ring-primary/40',
      )}
    >
      {/* video는 항상 렌더 (트랙 갱신 위해). 카메라 off 시 위에 오버레이. */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={muted}
        className={cn(
          'h-full w-full object-cover transition-opacity',
          videoPaused && 'opacity-0',
        )}
      />

      {videoPaused && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-zinc-800">
          <div className="flex h-20 w-20 items-center justify-center rounded-full bg-zinc-600 text-3xl font-semibold text-white">
            {initial}
          </div>
          <span className="text-sm text-zinc-300">{displayName}</span>
        </div>
      )}

      {/* 오버레이: 이름 + 마이크 상태 */}
      <div className="absolute bottom-2 left-2 flex items-center gap-1.5 rounded-md bg-black/60 px-2 py-1 backdrop-blur-sm">
        {audioPaused && <MicOff className="h-3.5 w-3.5 text-red-400" aria-label="음소거 중" />}
        <span className="text-xs font-medium text-white">{displayName}</span>
      </div>

      {videoPaused && (
        <div className="absolute right-2 top-2 rounded-md bg-black/60 p-1.5">
          <VideoOff className="h-3.5 w-3.5 text-red-400" aria-label="카메라 꺼짐" />
        </div>
      )}
    </div>
  )
}
