// Room / Peer 도메인 모델 (UI와 시그널링이 공유)

export type MediaKind = 'audio' | 'video'

export interface ProducerInfo {
  id: string
  kind: MediaKind
  paused: boolean
  appData?: Record<string, unknown>
}

export interface PeerInfo {
  id: string
  displayName: string
  producers: ProducerInfo[]
}

export interface RoomInfo {
  id: string
  name: string
  peers: PeerInfo[]
}
