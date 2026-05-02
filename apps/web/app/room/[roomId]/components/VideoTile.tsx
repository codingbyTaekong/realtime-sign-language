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
    if (!el || !stream) return

    // 같은 stream이면 재할당 스킵 (StrictMode 이중 실행 시 play() interrupt 방지)
    if (el.srcObject !== stream) {
      el.srcObject = stream

      const tracks = stream.getTracks()
      console.log(
        `[VideoTile:${displayName}] srcObject set — tracks:`,
        tracks.map(
          (t) => `${t.kind}(enabled=${t.enabled},muted=${t.muted},readyState=${t.readyState})`,
        ),
      )
    }

    // 명시적 play() — Chrome/Safari autoplay 정책 차단 우회.
    el.play().catch((err: Error) => {
      // AbortError는 StrictMode cleanup이 일으키는 정상 케이스 — 다음 effect에서 재시도됨.
      if (err.name === 'AbortError') return
      console.warn(`[VideoTile:${displayName}] play() rejected:`, err.message)
    })

    // 주의: cleanup에서 srcObject=null 하지 않음.
    // null 설정 시 진행 중인 play()가 'interrupted by a new load request'로 reject되고,
    // StrictMode 이중 실행이나 stream 객체 동일 참조 재마운트에서 재생이 끊김.
    // 트랙 자체는 useSFU.leave()에서 track.stop() 호출하므로 별도 srcObject 정리 불필요.
  }, [stream, displayName])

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
