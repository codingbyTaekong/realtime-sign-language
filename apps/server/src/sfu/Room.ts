import * as mediasoup from 'mediasoup'
import { EventEmitter } from 'node:events'
import type { RoomInfo } from '@sfu-mediapipe/shared'
import { env } from '../config/env.js'
import { logger } from '../config/logger.js'
import {
  decrementRouterCount,
  getLeastLoadedWorker,
  incrementRouterCount,
  MEDIA_CODECS,
} from './mediasoupWorker.js'
import { Peer } from './Peer.js'

export interface RoomEvents {
  empty: () => void
}

export class Room extends EventEmitter {
  readonly id: string
  readonly name: string
  private worker!: mediasoup.types.Worker
  private router!: mediasoup.types.Router
  private readonly peers = new Map<string, Peer>()

  private constructor(id: string, name: string) {
    super()
    this.id = id
    this.name = name
  }

  static async create(id: string, name: string): Promise<Room> {
    const room = new Room(id, name)
    const entry = getLeastLoadedWorker()
    room.worker = entry.worker
    room.router = await entry.worker.createRouter({ mediaCodecs: MEDIA_CODECS })
    incrementRouterCount(entry.worker)

    // Worker가 죽으면 Router도 자동으로 close 이벤트 emit.
    room.router.observer.on('close', () => {
      logger.warn({ roomId: room.id }, 'router closed — broadcasting peer:left for all peers')
      // 남은 peer들에게 즉시 알림 (재참여 트리거).
      for (const peer of room.peers.values()) {
        try {
          peer.socket.emit('error', 'router closed unexpectedly')
        } catch {
          // ignore
        }
      }
    })

    return room
  }

  get rtpCapabilities(): mediasoup.types.RtpCapabilities {
    return this.router.rtpCapabilities
  }

  get peerList(): Peer[] {
    return Array.from(this.peers.values())
  }

  get isEmpty(): boolean {
    return this.peers.size === 0
  }

  toInfo(): RoomInfo {
    return {
      id: this.id,
      name: this.name,
      peers: this.peerList.map((p) => p.toInfo()),
    }
  }

  // ── Peer 관리 ─────────────────────────────────────────────────
  addPeer(peer: Peer): void {
    this.peers.set(peer.id, peer)
  }

  getPeer(peerId: string): Peer | undefined {
    return this.peers.get(peerId)
  }

  removePeer(peerId: string): void {
    const peer = this.peers.get(peerId)
    if (!peer) return
    peer.close()
    this.peers.delete(peerId)

    if (this.isEmpty) this.emit('empty')
  }

  // ── Transport 생성 ────────────────────────────────────────────
  async createWebRtcTransport(): Promise<mediasoup.types.WebRtcTransport> {
    const transport = await this.router.createWebRtcTransport({
      listenIps: [
        {
          ip: env.MEDIASOUP_LISTEN_IP,
          announcedIp: env.MEDIASOUP_ANNOUNCED_IP,
        },
      ],
      enableUdp: true,
      enableTcp: true,
      preferUdp: true,
      initialAvailableOutgoingBitrate: 1_000_000,
    })

    transport.on('dtlsstatechange', (state) => {
      if (state === 'closed' || state === 'failed') transport.close()
    })

    return transport
  }

  // ── Consumer 생성 ────────────────────────────────────────────
  // rules/mediasoup-service.md:
  //   - canConsume() 체크 필수
  //   - paused: true 로 생성 후 클라이언트가 resume 요청 시 resume
  //   - 본인 Producer 자기소비 금지
  async createConsumer(
    consumerPeer: Peer,
    producerPeer: Peer,
    producer: mediasoup.types.Producer,
  ): Promise<mediasoup.types.Consumer | null> {
    if (consumerPeer.id === producerPeer.id) {
      logger.debug({ peerId: consumerPeer.id }, 'skip self-consume')
      return null
    }
    if (!consumerPeer.rtpCapabilities) {
      logger.warn({ peerId: consumerPeer.id }, 'no rtpCapabilities yet')
      return null
    }
    if (
      !this.router.canConsume({
        producerId: producer.id,
        rtpCapabilities: consumerPeer.rtpCapabilities,
      })
    ) {
      logger.warn(
        { producerId: producer.id, peerId: consumerPeer.id },
        'router cannot consume',
      )
      return null
    }

    const transport = consumerPeer.getRecvTransport()
    if (!transport) {
      logger.warn({ peerId: consumerPeer.id }, 'no recv transport')
      return null
    }

    const consumer = await transport.consume({
      producerId: producer.id,
      rtpCapabilities: consumerPeer.rtpCapabilities,
      paused: true,
    })

    // Consumer 정리: 부모 transport / producer가 닫히면 자동 close + 알림.
    consumer.on('transportclose', () => {
      consumerPeer.removeConsumer(consumer.id)
    })
    consumer.on('producerclose', () => {
      consumerPeer.removeConsumer(consumer.id)
      consumerPeer.socket.emit('peer:producer:closed', {
        peerId: producerPeer.id,
        producerId: producer.id,
      })
    })

    consumerPeer.addConsumer(consumer)
    return consumer
  }

  // ── 브로드캐스트 ──────────────────────────────────────────────
  broadcast(event: Parameters<Peer['socket']['emit']>[0], data: unknown): void {
    for (const peer of this.peers.values()) {
      ;(peer.socket.emit as (e: string, d: unknown) => void)(event, data)
    }
  }

  broadcastExcept(
    excludePeerId: string,
    event: Parameters<Peer['socket']['emit']>[0],
    data: unknown,
  ): void {
    for (const peer of this.peers.values()) {
      if (peer.id === excludePeerId) continue
      ;(peer.socket.emit as (e: string, d: unknown) => void)(event, data)
    }
  }

  // ── 정리 ──────────────────────────────────────────────────────
  close(): void {
    for (const peer of this.peers.values()) peer.close()
    this.peers.clear()
    this.router.close()
    decrementRouterCount(this.worker)
    this.removeAllListeners()
  }
}
