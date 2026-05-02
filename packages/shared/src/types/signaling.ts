// Socket.io 시그널링 이벤트 타입.
// 서버(socket.io)와 클라이언트(socket.io-client) 양쪽이 import해서 사용한다.
// mediasoup 고유 타입(RtpParameters 등)은 string-literal 대신 unknown으로 두고
// 호출 측에서 mediasoup / mediasoup-client의 타입으로 단언한다.
//   - 이유: shared 패키지가 mediasoup에 의존하지 않도록 (서버/브라우저 양쪽 불필요한 의존 회피)

import type { MediaKind, PeerInfo, ProducerInfo, RoomInfo } from './room'

// ── mediasoup 타입의 통과(pass-through) alias ──────────────────────
// 호출자가 mediasoup-client.types.RtpCapabilities 등으로 단언해서 사용.
export type RtpCapabilitiesLike = unknown
export type RtpParametersLike = unknown
export type DtlsParametersLike = unknown
export type IceParametersLike = unknown
export type IceCandidateLike = unknown
export type SctpParametersLike = unknown
export type SctpCapabilitiesLike = unknown

// ── 공통 ─────────────────────────────────────────────────────────────
export type AckCallback<T = void> = (error: string | null, data?: T) => void

export type TransportDirection = 'send' | 'recv'

export interface TransportOptions {
  id: string
  iceParameters: IceParametersLike
  iceCandidates: IceCandidateLike[]
  dtlsParameters: DtlsParametersLike
  sctpParameters?: SctpParametersLike
}

export interface ConsumerOptions {
  id: string
  producerId: string
  kind: MediaKind
  rtpParameters: RtpParametersLike
  type: 'simple' | 'simulcast' | 'svc' | 'pipe'
  producerPaused: boolean
}

// ── Server → Client events ───────────────────────────────────────────
export interface ServerToClientEvents {
  'room:joined': (data: { room: RoomInfo; selfPeerId: string }) => void
  'peer:joined': (peer: PeerInfo) => void
  'peer:left': (peerId: string) => void
  'peer:producer:new': (data: { peerId: string; producer: ProducerInfo }) => void
  'peer:producer:closed': (data: { peerId: string; producerId: string }) => void
  'peer:producer:paused': (data: { peerId: string; producerId: string }) => void
  'peer:producer:resumed': (data: { peerId: string; producerId: string }) => void
  'sign:translation': (data: SignTranslationEvent) => void
  error: (message: string) => void
}

// ── Client → Server events ───────────────────────────────────────────
export interface ClientToServerEvents {
  'room:join': (
    data: { roomId: string; displayName: string },
    cb: AckCallback<RoomInfo>,
  ) => void

  'room:leave': (cb: AckCallback) => void

  'router:capabilities': (cb: AckCallback<RtpCapabilitiesLike>) => void

  'transport:create': (
    data: { direction: TransportDirection },
    cb: AckCallback<TransportOptions>,
  ) => void

  'transport:connect': (
    data: { transportId: string; dtlsParameters: DtlsParametersLike },
    cb: AckCallback,
  ) => void

  'producer:create': (
    data: {
      transportId: string
      kind: MediaKind
      rtpParameters: RtpParametersLike
      appData?: Record<string, unknown>
    },
    cb: AckCallback<{ producerId: string }>,
  ) => void

  'producer:pause': (
    data: { producerId: string },
    cb: AckCallback,
  ) => void

  'producer:resume': (
    data: { producerId: string },
    cb: AckCallback,
  ) => void

  'consumer:create': (
    data: {
      transportId: string
      producerId: string
      rtpCapabilities: RtpCapabilitiesLike
    },
    cb: AckCallback<ConsumerOptions>,
  ) => void

  'consumer:resume': (
    data: { consumerId: string },
    cb: AckCallback,
  ) => void

  // 수화 모드 토글 / landmark 스트림 (Phase 2에서 사용)
  'sign:enable': (cb: AckCallback) => void
  'sign:disable': (cb: AckCallback) => void
  'sign:landmarks': (data: SignLandmarksFrame) => void
}

// ── 수화 번역 관련 (Phase 2) ─────────────────────────────────────────
export interface SignLandmarksFrame {
  timestamp: number
  pose?: Float32Array | number[]
  leftHand?: Float32Array | number[]
  rightHand?: Float32Array | number[]
}

export interface SignTranslationEvent {
  fromPeerId: string
  text: string
  timestamp: number
  isFinal: boolean
}
