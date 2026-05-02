import type * as mediasoup from 'mediasoup'
import type { Socket } from 'socket.io'
import type {
  ClientToServerEvents,
  PeerInfo,
  ServerToClientEvents,
} from '@sfu-mediapipe/shared'

// 단일 참여자 단위.
// 1 Peer = 1 Socket + 1 SendTransport + 1 RecvTransport + N Producers + M Consumers.
//
// 모든 mediasoup 리소스는 이 클래스 내부에서만 close 한다 (rules/mediasoup-service.md).
export class Peer {
  readonly id: string
  readonly displayName: string
  readonly socket: Socket<ClientToServerEvents, ServerToClientEvents>

  // Consumer 생성 시 클라이언트에서 보내준 RTP capabilities를 저장.
  // 첫 consumer:create 호출 시점에 set 됨.
  rtpCapabilities?: mediasoup.types.RtpCapabilities

  private sendTransport?: mediasoup.types.WebRtcTransport
  private recvTransport?: mediasoup.types.WebRtcTransport
  private readonly producers = new Map<string, mediasoup.types.Producer>()
  private readonly consumers = new Map<string, mediasoup.types.Consumer>()

  constructor(
    id: string,
    displayName: string,
    socket: Socket<ClientToServerEvents, ServerToClientEvents>,
  ) {
    this.id = id
    this.displayName = displayName
    this.socket = socket
  }

  // ── Transport ─────────────────────────────────────────────────
  setSendTransport(transport: mediasoup.types.WebRtcTransport): void {
    this.sendTransport = transport
  }
  setRecvTransport(transport: mediasoup.types.WebRtcTransport): void {
    this.recvTransport = transport
  }
  getSendTransport(): mediasoup.types.WebRtcTransport | undefined {
    return this.sendTransport
  }
  getRecvTransport(): mediasoup.types.WebRtcTransport | undefined {
    return this.recvTransport
  }
  getTransportById(id: string): mediasoup.types.WebRtcTransport | undefined {
    if (this.sendTransport?.id === id) return this.sendTransport
    if (this.recvTransport?.id === id) return this.recvTransport
    return undefined
  }

  // ── Producer ─────────────────────────────────────────────────
  addProducer(producer: mediasoup.types.Producer): void {
    this.producers.set(producer.id, producer)
  }
  getProducer(producerId: string): mediasoup.types.Producer | undefined {
    return this.producers.get(producerId)
  }
  removeProducer(producerId: string): void {
    this.producers.delete(producerId)
  }
  get producerList(): mediasoup.types.Producer[] {
    return Array.from(this.producers.values())
  }

  // ── Consumer ─────────────────────────────────────────────────
  addConsumer(consumer: mediasoup.types.Consumer): void {
    this.consumers.set(consumer.id, consumer)
  }
  getConsumer(consumerId: string): mediasoup.types.Consumer | undefined {
    return this.consumers.get(consumerId)
  }
  removeConsumer(consumerId: string): void {
    this.consumers.delete(consumerId)
  }

  // ── 직렬화 ──────────────────────────────────────────────────
  toInfo(): PeerInfo {
    return {
      id: this.id,
      displayName: this.displayName,
      producers: this.producerList.map((p) => ({
        id: p.id,
        kind: p.kind,
        paused: p.paused,
        appData: p.appData as Record<string, unknown> | undefined,
      })),
    }
  }

  // ── 정리 (rules/mediasoup-service.md의 close 순서 준수) ──────
  close(): void {
    // 1. Producer close (Consumer는 'producerclose' 이벤트로 자동 close)
    for (const producer of this.producers.values()) producer.close()
    this.producers.clear()

    // 2. Consumer close
    for (const consumer of this.consumers.values()) consumer.close()
    this.consumers.clear()

    // 3. Transport close (Producer/Consumer가 닫힌 후)
    this.sendTransport?.close()
    this.recvTransport?.close()
    this.sendTransport = undefined
    this.recvTransport = undefined
  }
}
