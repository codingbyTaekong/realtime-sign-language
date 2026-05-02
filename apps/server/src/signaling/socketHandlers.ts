import type * as mediasoup from 'mediasoup'
import type { Server, Socket } from 'socket.io'
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  TransportOptions,
} from '@sfu-mediapipe/shared'
import { logger } from '../config/logger.js'
import { Peer } from '../sfu/Peer.js'
import { Room } from '../sfu/Room.js'
import { roomRegistry } from '../sfu/RoomRegistry.js'

type IoServer = Server<ClientToServerEvents, ServerToClientEvents>
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents>

interface SocketData {
  roomId?: string
}

// rules/mediasoup-service.md: handler 내부에서 절대 throw 금지 — ack에 error 문자열 전달.
function handleError(err: unknown, where: string): string {
  const message = err instanceof Error ? err.message : String(err)
  logger.error({ err, where }, 'signaling error')
  return message
}

function getContext(socket: AppSocket): { room: Room; peer: Peer } | null {
  const data = socket.data as SocketData
  if (!data.roomId) return null
  const room = roomRegistry.get(data.roomId)
  if (!room) return null
  const peer = room.getPeer(socket.id)
  if (!peer) return null
  return { room, peer }
}

export function registerSocketHandlers(io: IoServer): void {
  io.on('connection', (socket: AppSocket) => {
    logger.info({ socketId: socket.id }, 'socket connected')

    // ── 1. 룸 참여 (idempotent) ──────────────────────────────
    // 같은 socket이 같은 룸에 재진입 요청 시 에러 대신 현재 상태 반환.
    // React StrictMode 이중 마운트 / 일시적 재연결에서 안전.
    socket.on('room:join', async ({ roomId, displayName }, cb) => {
      try {
        const room = await roomRegistry.getOrCreate(roomId)

        let peer = room.getPeer(socket.id)
        if (peer) {
          logger.warn(
            { roomId, peerId: peer.id, displayName },
            'idempotent rejoin (peer already in room)',
          )
        } else {
          peer = new Peer(socket.id, displayName, socket)
          room.addPeer(peer)

          ;(socket.data as SocketData).roomId = roomId
          await socket.join(roomId)

          // 기존 참여자들에게 새 참여자 알림 (idempotent rejoin은 알림 없음).
          room.broadcastExcept(peer.id, 'peer:joined', peer.toInfo())

          logger.info({ roomId, peerId: peer.id, displayName }, 'peer joined')
        }

        const info = room.toInfo()
        // 본인 정보를 응답에서 제외 (클라이언트가 자기 자신은 알고 있음).
        const peersExceptSelf = info.peers.filter((p) => p.id !== peer.id)

        cb(null, { ...info, peers: peersExceptSelf })
      } catch (err) {
        cb(handleError(err, 'room:join'))
      }
    })

    // ── 2. Router RTP Capabilities 요청 ─────────────────────
    socket.on('router:capabilities', (cb) => {
      const ctx = getContext(socket)
      if (!ctx) return cb('not in room')
      cb(null, ctx.room.rtpCapabilities)
    })

    // ── 3. Transport 생성 ────────────────────────────────────
    // 같은 direction의 기존 transport는 close (재연결 / StrictMode 대응).
    socket.on('transport:create', async ({ direction }, cb) => {
      try {
        const ctx = getContext(socket)
        if (!ctx) return cb('not in room')

        // 기존 transport 정리
        const existing =
          direction === 'send' ? ctx.peer.getSendTransport() : ctx.peer.getRecvTransport()
        if (existing) {
          logger.warn(
            { peerId: ctx.peer.id, direction, transportId: existing.id },
            'closing stale transport before creating new one',
          )
          existing.close()
        }

        const transport = await ctx.room.createWebRtcTransport()

        if (direction === 'send') ctx.peer.setSendTransport(transport)
        else ctx.peer.setRecvTransport(transport)

        const options: TransportOptions = {
          id: transport.id,
          iceParameters: transport.iceParameters,
          iceCandidates: transport.iceCandidates,
          dtlsParameters: transport.dtlsParameters,
          ...(transport.sctpParameters
            ? { sctpParameters: transport.sctpParameters }
            : {}),
        }
        cb(null, options)
      } catch (err) {
        cb(handleError(err, 'transport:create'))
      }
    })

    // ── 4. Transport 연결 (DTLS handshake) ────────────────────
    socket.on('transport:connect', async ({ transportId, dtlsParameters }, cb) => {
      try {
        const ctx = getContext(socket)
        if (!ctx) return cb('not in room')

        const transport = ctx.peer.getTransportById(transportId)
        if (!transport) return cb('transport not found')

        await transport.connect({
          dtlsParameters: dtlsParameters as mediasoup.types.DtlsParameters,
        })
        cb(null)
      } catch (err) {
        cb(handleError(err, 'transport:connect'))
      }
    })

    // ── 5. Producer 생성 (카메라/마이크 발행) ─────────────────
    socket.on('producer:create', async ({ transportId, kind, rtpParameters, appData }, cb) => {
      try {
        const ctx = getContext(socket)
        if (!ctx) return cb('not in room')

        const transport = ctx.peer.getSendTransport()
        if (!transport || transport.id !== transportId) {
          return cb('send transport not found')
        }

        const producer = await transport.produce({
          kind,
          rtpParameters: rtpParameters as mediasoup.types.RtpParameters,
          appData,
        })

        producer.on('transportclose', () => {
          ctx.peer.removeProducer(producer.id)
        })

        ctx.peer.addProducer(producer)

        // 다른 참여자들에게 새 Producer 알림.
        ctx.room.broadcastExcept(socket.id, 'peer:producer:new', {
          peerId: socket.id,
          producer: { id: producer.id, kind: producer.kind, paused: producer.paused },
        })

        cb(null, { producerId: producer.id })
      } catch (err) {
        cb(handleError(err, 'producer:create'))
      }
    })

    // ── 6. Producer pause / resume ────────────────────────────
    socket.on('producer:pause', async ({ producerId }, cb) => {
      try {
        const ctx = getContext(socket)
        if (!ctx) return cb('not in room')
        const producer = ctx.peer.getProducer(producerId)
        if (!producer) return cb('producer not found')

        await producer.pause()
        ctx.room.broadcastExcept(socket.id, 'peer:producer:paused', {
          peerId: socket.id,
          producerId,
        })
        cb(null)
      } catch (err) {
        cb(handleError(err, 'producer:pause'))
      }
    })

    socket.on('producer:resume', async ({ producerId }, cb) => {
      try {
        const ctx = getContext(socket)
        if (!ctx) return cb('not in room')
        const producer = ctx.peer.getProducer(producerId)
        if (!producer) return cb('producer not found')

        await producer.resume()
        ctx.room.broadcastExcept(socket.id, 'peer:producer:resumed', {
          peerId: socket.id,
          producerId,
        })
        cb(null)
      } catch (err) {
        cb(handleError(err, 'producer:resume'))
      }
    })

    // ── 7. Consumer 생성 (다른 참여자 구독) ───────────────────
    socket.on('consumer:create', async ({ transportId, producerId, rtpCapabilities }, cb) => {
      try {
        const ctx = getContext(socket)
        if (!ctx) return cb('not in room')

        const recvTransport = ctx.peer.getRecvTransport()
        if (!recvTransport || recvTransport.id !== transportId) {
          return cb('recv transport not found')
        }

        // 첫 consumer 요청 시점에 클라이언트의 RTP capabilities 저장.
        ctx.peer.rtpCapabilities = rtpCapabilities as mediasoup.types.RtpCapabilities

        // Producer 소유자 Peer 찾기.
        let producer: mediasoup.types.Producer | undefined
        let producerPeer: Peer | undefined
        for (const peer of ctx.room.peerList) {
          producer = peer.getProducer(producerId)
          if (producer) {
            producerPeer = peer
            break
          }
        }
        if (!producer || !producerPeer) return cb('producer not found in room')

        const consumer = await ctx.room.createConsumer(ctx.peer, producerPeer, producer)
        if (!consumer) return cb('cannot consume')

        cb(null, {
          id: consumer.id,
          producerId: consumer.producerId,
          kind: consumer.kind,
          rtpParameters: consumer.rtpParameters,
          type: consumer.type,
          producerPaused: consumer.producerPaused,
        })
      } catch (err) {
        cb(handleError(err, 'consumer:create'))
      }
    })

    // ── 8. Consumer resume ────────────────────────────────────
    socket.on('consumer:resume', async ({ consumerId }, cb) => {
      try {
        const ctx = getContext(socket)
        if (!ctx) return cb('not in room')
        const consumer = ctx.peer.getConsumer(consumerId)
        if (!consumer) return cb('consumer not found')

        await consumer.resume()
        cb(null)
      } catch (err) {
        cb(handleError(err, 'consumer:resume'))
      }
    })

    // ── 9. Sign language placeholders (Phase 2) ──────────────
    socket.on('sign:enable', (cb) => {
      logger.debug({ socketId: socket.id }, 'sign:enable (phase2)')
      cb(null)
    })
    socket.on('sign:disable', (cb) => {
      logger.debug({ socketId: socket.id }, 'sign:disable (phase2)')
      cb(null)
    })
    socket.on('sign:landmarks', () => {
      // Phase 2에서 OpenAI Realtime relay로 forward.
    })

    // ── 10. 룸 퇴장 ───────────────────────────────────────────
    const handleLeave = (reason: string): void => {
      const data = socket.data as SocketData
      const roomId = data.roomId
      if (!roomId) return

      const room = roomRegistry.get(roomId)
      if (!room) return

      room.removePeer(socket.id)
      room.broadcastExcept(socket.id, 'peer:left', socket.id)
      data.roomId = undefined
      logger.info({ roomId, peerId: socket.id, reason }, 'peer left')
    }

    socket.on('room:leave', (cb) => {
      handleLeave('room:leave')
      cb(null)
    })

    socket.on('disconnect', (reason) => {
      handleLeave(`disconnect:${reason}`)
    })
  })
}
