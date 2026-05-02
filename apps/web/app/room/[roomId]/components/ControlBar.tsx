'use client'

import { Mic, MicOff, PhoneOff, Video, VideoOff } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

interface Props {
  isMicOn: boolean
  isCamOn: boolean
  onToggleMic: () => void
  onToggleCam: () => void
  onLeave: () => void
}

export function ControlBar({ isMicOn, isCamOn, onToggleMic, onToggleCam, onLeave }: Props) {
  return (
    <div className="flex items-center justify-center gap-3 border-t border-zinc-800 bg-zinc-900 px-6 py-4">
      <ControlButton
        active={!isMicOn}
        onClick={onToggleMic}
        ariaLabel={isMicOn ? '마이크 끄기' : '마이크 켜기'}
        icon={isMicOn ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
        label={isMicOn ? '음소거' : '음소거 해제'}
      />
      <ControlButton
        active={!isCamOn}
        onClick={onToggleCam}
        ariaLabel={isCamOn ? '카메라 끄기' : '카메라 켜기'}
        icon={isCamOn ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
        label={isCamOn ? '카메라 끄기' : '카메라 켜기'}
      />
      <ControlButton
        active
        onClick={onLeave}
        variant="danger"
        ariaLabel="회의에서 나가기"
        icon={<PhoneOff className="h-5 w-5" />}
        label="나가기"
      />
    </div>
  )
}

interface ControlButtonProps {
  onClick: () => void
  icon: ReactNode
  label: string
  ariaLabel: string
  active?: boolean
  variant?: 'default' | 'danger'
}

function ControlButton({
  onClick,
  icon,
  label,
  ariaLabel,
  active = false,
  variant = 'default',
}: ControlButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      title={ariaLabel}
      className={cn(
        'flex min-w-[80px] flex-col items-center gap-1 rounded-xl px-4 py-2.5 text-white transition-colors',
        'focus:outline-none focus:ring-2 focus:ring-primary/60',
        variant === 'danger'
          ? 'bg-danger hover:bg-danger/90'
          : active
            ? 'bg-danger hover:bg-danger/90'
            : 'bg-zinc-700 hover:bg-zinc-600',
      )}
    >
      {icon}
      <span className="text-xs font-medium">{label}</span>
    </button>
  )
}
