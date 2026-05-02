'use client'

import type { RemoteStream } from '@/hooks/useSFU'
import { cn } from '@/lib/cn'
import { VideoTile } from './VideoTile'

interface Props {
  localStream: MediaStream | null
  localDisplayName: string
  isMicOn: boolean
  isCamOn: boolean
  remoteStreams: Map<string, RemoteStream>
}

export function VideoGrid({
  localStream,
  localDisplayName,
  isMicOn,
  isCamOn,
  remoteStreams,
}: Props) {
  const total = remoteStreams.size + 1
  const cols = gridCols(total)

  return (
    <div className={cn('grid h-full w-full gap-2 p-2', cols)}>
      <VideoTile
        stream={localStream}
        displayName={`${localDisplayName} (나)`}
        muted
        audioPaused={!isMicOn}
        videoPaused={!isCamOn}
        isLocal
      />
      {[...remoteStreams.values()].map((rs) => (
        <VideoTile
          key={rs.peerId}
          stream={rs.stream}
          displayName={rs.displayName}
          audioPaused={rs.audioPaused}
          videoPaused={rs.videoPaused}
        />
      ))}
    </div>
  )
}

function gridCols(n: number): string {
  if (n <= 1) return 'grid-cols-1'
  if (n <= 2) return 'grid-cols-2'
  if (n <= 4) return 'grid-cols-2 md:grid-cols-2'
  if (n <= 9) return 'grid-cols-3'
  if (n <= 16) return 'grid-cols-4'
  return 'grid-cols-5'
}
