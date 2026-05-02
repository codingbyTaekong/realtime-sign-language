# Phase 1 — SFU 기반 N:M 화상채팅 기반 구축

## 목표

mediasoup v3 기반의 N:M 화상채팅 서버와 Next.js 클라이언트를 구축한다.
인증, 룸 관리, 영상/음성 송수신, 기본 UI까지 완성한다.

---

## 1. 프로젝트 초기화

### 1.1 monorepo 구조 (pnpm workspaces)

```bash
pnpm init
# pnpm-workspace.yaml 생성
# apps/web, apps/server, packages/shared 초기화
```

**`pnpm-workspace.yaml`**
```yaml
packages:
  - 'apps/*'
  - 'packages/*'
```

**루트 `package.json`**
```json
{
  "name": "sfu-mediapipe",
  "private": true,
  "scripts": {
    "dev": "concurrently \"pnpm -F server dev\" \"pnpm -F web dev\"",
    "build": "pnpm -r build",
    "type-check": "pnpm -r type-check"
  },
  "devDependencies": {
    "concurrently": "^8.x",
    "typescript": "^5.x"
  }
}
```

### 1.2 환경 변수 구조

```
apps/server/.env
  PORT=3001
  MEDIASOUP_LISTEN_IP=0.0.0.0
  MEDIASOUP_ANNOUNCED_IP=127.0.0.1   # 프로덕션에서 공인 IP로 변경
  MEDIASOUP_RTC_MIN_PORT=10000
  MEDIASOUP_RTC_MAX_PORT=10100
  DATABASE_URL=postgresql://user:pass@localhost:5432/sfumeet
  REDIS_URL=redis://localhost:6379
  JWT_SECRET=your-secret-key

apps/web/.env.local
  NEXT_PUBLIC_SERVER_URL=http://localhost:3001
  NEXTAUTH_URL=http://localhost:3000
  NEXTAUTH_SECRET=your-nextauth-secret
  GOOGLE_CLIENT_ID=...
  GOOGLE_CLIENT_SECRET=...
```

---

## 2. Docker Compose 환경

### `docker-compose.yml`

```yaml
version: '3.9'

services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: sfumeet
      POSTGRES_USER: user
      POSTGRES_PASSWORD: pass
    ports:
      - '5432:5432'
    volumes:
      - postgres_data:/var/lib/postgresql/data

  redis:
    image: redis:7-alpine
    ports:
      - '6379:6379'
    command: redis-server --appendonly yes
    volumes:
      - redis_data:/data

  # 개발 시: server, web은 로컬에서 실행
  # 프로덕션: server, web 서비스도 추가

volumes:
  postgres_data:
  redis_data:
```

---

## 3. 공통 타입 패키지 (`packages/shared`)

### `packages/shared/types/signaling.ts`

```typescript
// ── Signaling 이벤트 타입 (클라이언트 ↔ 서버 공용) ──

export interface RoomInfo {
  id: string
  name: string
  peers: PeerInfo[]
}

export interface PeerInfo {
  id: string
  displayName: string
  device: string
  producers: ProducerInfo[]
}

export interface ProducerInfo {
  id: string
  kind: 'audio' | 'video'
  paused: boolean
}

// 서버 → 클라이언트 이벤트
export interface ServerToClientEvents {
  'room:joined': (data: { room: RoomInfo; selfPeerId: string }) => void
  'peer:joined': (peer: PeerInfo) => void
  'peer:left': (peerId: string) => void
  'peer:producer:new': (data: { peerId: string; producer: ProducerInfo }) => void
  'peer:producer:closed': (data: { peerId: string; producerId: string }) => void
  'peer:producer:paused': (data: { peerId: string; producerId: string }) => void
  'peer:producer:resumed': (data: { peerId: string; producerId: string }) => void
  'sign:translation': (data: { fromPeerId: string; text: string; timestamp: number }) => void
  'error': (message: string) => void
}

// 클라이언트 → 서버 이벤트
export interface ClientToServerEvents {
  'room:join': (data: { roomId: string; displayName: string }, cb: AckFn<RoomInfo>) => void
  'room:leave': (cb: AckFn<void>) => void
  'transport:create': (data: { direction: 'send' | 'recv' }, cb: AckFn<TransportOptions>) => void
  'transport:connect': (data: { transportId: string; dtlsParameters: DtlsParameters }, cb: AckFn<void>) => void
  'producer:create': (data: { transportId: string; kind: 'audio' | 'video'; rtpParameters: RtpParameters; appData?: object }, cb: AckFn<{ producerId: string }>) => void
  'producer:pause': (data: { producerId: string }, cb: AckFn<void>) => void
  'producer:resume': (data: { producerId: string }, cb: AckFn<void>) => void
  'consumer:create': (data: { transportId: string; producerId: string; rtpCapabilities: RtpCapabilities }, cb: AckFn<ConsumerOptions>) => void
  'consumer:resume': (data: { consumerId: string }, cb: AckFn<void>) => void
  'router:capabilities': (cb: AckFn<RtpCapabilities>) => void
}

type AckFn<T> = (error: string | null, data?: T) => void
```

> **주의**: `DtlsParameters`, `RtpParameters`, `RtpCapabilities`, `TransportOptions`, `ConsumerOptions`는 `mediasoup`와 `mediasoup-client` 패키지에서 import.

---

## 4. 서버 (`apps/server`)

### 4.1 패키지 구성

```json
{
  "name": "server",
  "dependencies": {
    "mediasoup": "^3.x",
    "socket.io": "^4.x",
    "express": "^4.x",
    "ioredis": "^5.x",
    "@prisma/client": "^5.x",
    "jsonwebtoken": "^9.x",
    "cors": "^2.x"
  },
  "devDependencies": {
    "prisma": "^5.x",
    "@types/express": "^4.x",
    "tsx": "^4.x",
    "nodemon": "^3.x"
  }
}
```

### 4.2 Prisma 스키마

```prisma
// apps/server/prisma/schema.prisma

generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model User {
  id          String   @id @default(cuid())
  email       String   @unique
  name        String
  avatarUrl   String?
  createdAt   DateTime @default(now())
  rooms       RoomMember[]
  recordings  Recording[]
}

model Room {
  id          String   @id @default(cuid())
  name        String
  slug        String   @unique  // URL-friendly ID (예: "team-standup-abc123")
  hostId      String
  isActive    Boolean  @default(true)
  createdAt   DateTime @default(now())
  closedAt    DateTime?
  members     RoomMember[]
  recordings  Recording[]
}

model RoomMember {
  id        String   @id @default(cuid())
  roomId    String
  userId    String
  joinedAt  DateTime @default(now())
  leftAt    DateTime?
  room      Room     @relation(fields: [roomId], references: [id])
  user      User     @relation(fields: [userId], references: [id])
}

model Recording {
  id        String   @id @default(cuid())
  roomId    String
  userId    String
  s3Key     String
  duration  Int?     // seconds
  size      Int?     // bytes
  layout    String   @default("grid")
  createdAt DateTime @default(now())
  room      Room     @relation(fields: [roomId], references: [id])
  user      User     @relation(fields: [userId], references: [id])
}
```

### 4.3 mediasoup Worker Pool

```typescript
// apps/server/src/sfu/mediasoupWorker.ts

import * as mediasoup from 'mediasoup'
import os from 'os'

const NUM_WORKERS = Math.max(os.cpus().length, 2)

export interface WorkerWithLoad {
  worker: mediasoup.types.Worker
  routerCount: number
}

const pool: WorkerWithLoad[] = []

export async function createWorkerPool(): Promise<void> {
  for (let i = 0; i < NUM_WORKERS; i++) {
    const worker = await mediasoup.createWorker({
      logLevel: process.env.NODE_ENV === 'production' ? 'warn' : 'debug',
      logTags: ['info', 'ice', 'dtls', 'rtp', 'srtp', 'rtcp'],
      rtcMinPort: Number(process.env.MEDIASOUP_RTC_MIN_PORT) || 10000,
      rtcMaxPort: Number(process.env.MEDIASOUP_RTC_MAX_PORT) || 10100,
    })

    worker.on('died', (error) => {
      console.error(`Worker ${worker.pid} died:`, error)
      // 죽은 Worker를 pool에서 제거하고 재생성
      const idx = pool.findIndex(w => w.worker === worker)
      if (idx !== -1) pool.splice(idx, 1)
      setTimeout(() => respawnWorker(i), 2000)
    })

    pool.push({ worker, routerCount: 0 })
  }
  console.log(`mediasoup: ${NUM_WORKERS} workers created`)
}

// 가장 Router가 적은 Worker 선택 (부하 분산)
export function getLeastLoadedWorker(): WorkerWithLoad {
  return pool.reduce((min, cur) => cur.routerCount < min.routerCount ? cur : min)
}

async function respawnWorker(index: number): Promise<void> {
  const worker = await mediasoup.createWorker({
    rtcMinPort: Number(process.env.MEDIASOUP_RTC_MIN_PORT) || 10000,
    rtcMaxPort: Number(process.env.MEDIASOUP_RTC_MAX_PORT) || 10100,
  })
  pool.push({ worker, routerCount: 0 })
}

// mediasoup Router에 사용할 RTP Codec 설정
export const MEDIA_CODECS: mediasoup.types.RtpCodecCapability[] = [
  {
    kind: 'audio',
    mimeType: 'audio/opus',
    clockRate: 48000,
    channels: 2,
  },
  {
    kind: 'video',
    mimeType: 'video/VP8',
    clockRate: 90000,
    parameters: { 'x-google-start-bitrate': 1000 },
  },
  {
    kind: 'video',
    mimeType: 'video/VP9',
    clockRate: 90000,
    parameters: { 'profile-id': 2, 'x-google-start-bitrate': 1000 },
  },
  {
    kind: 'video',
    mimeType: 'video/h264',
    clockRate: 90000,
    parameters: {
      'packetization-mode': 1,
      'profile-level-id': '4d0032',
      'level-asymmetry-allowed': 1,
      'x-google-start-bitrate': 1000,
    },
  },
]
```

### 4.4 Room 클래스

```typescript
// apps/server/src/sfu/Room.ts

import * as mediasoup from 'mediasoup'
import { getLeastLoadedWorker, MEDIA_CODECS } from './mediasoupWorker'
import { Peer } from './Peer'
import { EventEmitter } from 'events'

export class Room extends EventEmitter {
  readonly id: string
  readonly name: string
  private router!: mediasoup.types.Router
  private peers: Map<string, Peer> = new Map()

  private constructor(id: string, name: string) {
    super()
    this.id = id
    this.name = name
  }

  static async create(id: string, name: string): Promise<Room> {
    const room = new Room(id, name)
    const { worker, routerCount } = getLeastLoadedWorker()
    room.router = await worker.createRouter({ mediaCodecs: MEDIA_CODECS })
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

  addPeer(peer: Peer): void {
    this.peers.set(peer.id, peer)
  }

  getPeer(peerId: string): Peer | undefined {
    return this.peers.get(peerId)
  }

  removePeer(peerId: string): void {
    const peer = this.peers.get(peerId)
    if (peer) {
      peer.close()
      this.peers.delete(peerId)
    }
    if (this.isEmpty) {
      this.emit('empty')
    }
  }

  async createWebRtcTransport(peerId: string): Promise<mediasoup.types.WebRtcTransport> {
    const transport = await this.router.createWebRtcTransport({
      listenIps: [
        {
          ip: process.env.MEDIASOUP_LISTEN_IP || '0.0.0.0',
          announcedIp: process.env.MEDIASOUP_ANNOUNCED_IP || '127.0.0.1',
        },
      ],
      enableUdp: true,
      enableTcp: true,
      preferUdp: true,
      initialAvailableOutgoingBitrate: 1_000_000,
      minimumAvailableOutgoingBitrate: 600_000,
      maxSctpMessageSize: 262144,
    })

    // 연결 속도 모니터링
    transport.on('dtlsstatechange', (dtlsState) => {
      if (dtlsState === 'closed') transport.close()
    })

    transport.on('close', () => {
      console.log(`Transport ${transport.id} closed for peer ${peerId}`)
    })

    return transport
  }

  async createConsumer(
    consumerPeer: Peer,
    producerPeer: Peer,
    producer: mediasoup.types.Producer,
  ): Promise<mediasoup.types.Consumer | null> {
    if (!this.router.canConsume({ producerId: producer.id, rtpCapabilities: consumerPeer.rtpCapabilities! })) {
      console.warn(`Cannot consume producer ${producer.id} for peer ${consumerPeer.id}`)
      return null
    }

    const transport = consumerPeer.getRecvTransport()
    if (!transport) return null

    const consumer = await transport.consume({
      producerId: producer.id,
      rtpCapabilities: consumerPeer.rtpCapabilities!,
      paused: true, // 클라이언트가 resume 호출 전까지 일시정지
    })

    consumer.on('transportclose', () => consumer.close())
    consumer.on('producerclose', () => {
      consumer.close()
      consumerPeer.socket.emit('peer:producer:closed', {
        peerId: producerPeer.id,
        producerId: producer.id,
      })
    })

    return consumer
  }

  broadcastExcept(excludePeerId: string, event: string, data: unknown): void {
    this.peers.forEach((peer) => {
      if (peer.id !== excludePeerId) {
        peer.socket.emit(event, data)
      }
    })
  }

  broadcast(event: string, data: unknown): void {
    this.peers.forEach((peer) => peer.socket.emit(event, data))
  }

  close(): void {
    this.router.close()
    this.peers.forEach(peer => peer.close())
    this.peers.clear()
  }
}
```

### 4.5 Peer 클래스

```typescript
// apps/server/src/sfu/Peer.ts

import * as mediasoup from 'mediasoup'
import { Socket } from 'socket.io'

export class Peer {
  readonly id: string
  readonly displayName: string
  readonly socket: Socket

  rtpCapabilities?: mediasoup.types.RtpCapabilities

  private sendTransport?: mediasoup.types.WebRtcTransport
  private recvTransport?: mediasoup.types.WebRtcTransport
  private producers: Map<string, mediasoup.types.Producer> = new Map()
  private consumers: Map<string, mediasoup.types.Consumer> = new Map()

  constructor(id: string, displayName: string, socket: Socket) {
    this.id = id
    this.displayName = displayName
    this.socket = socket
  }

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

  addProducer(producer: mediasoup.types.Producer): void {
    this.producers.set(producer.id, producer)
  }

  getProducer(producerId: string): mediasoup.types.Producer | undefined {
    return this.producers.get(producerId)
  }

  get producerList(): mediasoup.types.Producer[] {
    return Array.from(this.producers.values())
  }

  addConsumer(consumer: mediasoup.types.Consumer): void {
    this.consumers.set(consumer.id, consumer)
  }

  getConsumer(consumerId: string): mediasoup.types.Consumer | undefined {
    return this.consumers.get(consumerId)
  }

  toInfo() {
    return {
      id: this.id,
      displayName: this.displayName,
      producers: this.producerList.map(p => ({
        id: p.id,
        kind: p.kind,
        paused: p.paused,
      })),
    }
  }

  close(): void {
    this.sendTransport?.close()
    this.recvTransport?.close()
    this.producers.forEach(p => p.close())
    this.consumers.forEach(c => c.close())
  }
}
```

### 4.6 Signaling Handler (핵심)

```typescript
// apps/server/src/signaling/socketHandlers.ts

import { Server, Socket } from 'socket.io'
import { Room } from '../sfu/Room'
import { Peer } from '../sfu/Peer'
import { RtpCapabilities } from 'mediasoup/node/lib/types'

const rooms: Map<string, Room> = new Map()

// roomId → peerId → Peer 매핑 (빠른 조회)
function getRoomAndPeer(socket: Socket): { room: Room; peer: Peer } | null {
  const roomId = (socket.data as any).roomId as string
  const peerId = socket.id
  const room = rooms.get(roomId)
  const peer = room?.getPeer(peerId)
  if (!room || !peer) return null
  return { room, peer }
}

export function registerSocketHandlers(io: Server): void {
  io.on('connection', (socket: Socket) => {
    console.log(`Socket connected: ${socket.id}`)

    // ── 1. 룸 참여 ──────────────────────────────────────────────
    socket.on('room:join', async ({ roomId, displayName }, cb) => {
      try {
        let room = rooms.get(roomId)
        if (!room) {
          room = await Room.create(roomId, roomId)
          rooms.set(roomId, room)
          room.on('empty', () => {
            room!.close()
            rooms.delete(roomId)
          })
        }

        const peer = new Peer(socket.id, displayName, socket)
        room.addPeer(peer)
        socket.data = { roomId }
        socket.join(roomId)

        // 기존 참여자들에게 새 참여자 알림
        room.broadcastExcept(peer.id, 'peer:joined', peer.toInfo())

        cb(null, {
          id: room.id,
          name: room.name,
          peers: room.peerList
            .filter(p => p.id !== peer.id)
            .map(p => p.toInfo()),
        })
      } catch (err: any) {
        cb(err.message)
      }
    })

    // ── 2. Router RTP Capabilities 요청 ─────────────────────────
    socket.on('router:capabilities', (cb) => {
      const ctx = getRoomAndPeer(socket)
      if (!ctx) return cb('not in room')
      cb(null, ctx.room.rtpCapabilities)
    })

    // ── 3. Transport 생성 ────────────────────────────────────────
    socket.on('transport:create', async ({ direction }, cb) => {
      try {
        const ctx = getRoomAndPeer(socket)
        if (!ctx) return cb('not in room')

        const transport = await ctx.room.createWebRtcTransport(socket.id)

        if (direction === 'send') ctx.peer.setSendTransport(transport)
        else ctx.peer.setRecvTransport(transport)

        cb(null, {
          id: transport.id,
          iceParameters: transport.iceParameters,
          iceCandidates: transport.iceCandidates,
          dtlsParameters: transport.dtlsParameters,
          sctpParameters: transport.sctpParameters,
        })
      } catch (err: any) {
        cb(err.message)
      }
    })

    // ── 4. Transport 연결 (DTLS handshake) ──────────────────────
    socket.on('transport:connect', async ({ transportId, dtlsParameters }, cb) => {
      try {
        const ctx = getRoomAndPeer(socket)
        if (!ctx) return cb('not in room')

        const transport =
          ctx.peer.getSendTransport()?.id === transportId
            ? ctx.peer.getSendTransport()
            : ctx.peer.getRecvTransport()

        if (!transport) return cb('transport not found')
        await transport.connect({ dtlsParameters })
        cb(null)
      } catch (err: any) {
        cb(err.message)
      }
    })

    // ── 5. Producer 생성 (카메라/마이크 발행) ────────────────────
    socket.on('producer:create', async ({ transportId, kind, rtpParameters, appData }, cb) => {
      try {
        const ctx = getRoomAndPeer(socket)
        if (!ctx) return cb('not in room')

        const transport = ctx.peer.getSendTransport()
        if (!transport || transport.id !== transportId) return cb('send transport not found')

        const producer = await transport.produce({ kind, rtpParameters, appData })
        ctx.peer.addProducer(producer)

        producer.on('transportclose', () => producer.close())

        // 다른 참여자들에게 새 Producer 알림
        ctx.room.broadcastExcept(socket.id, 'peer:producer:new', {
          peerId: socket.id,
          producer: { id: producer.id, kind: producer.kind, paused: producer.paused },
        })

        cb(null, { producerId: producer.id })
      } catch (err: any) {
        cb(err.message)
      }
    })

    // ── 6. Producer 일시정지/재개 ────────────────────────────────
    socket.on('producer:pause', async ({ producerId }, cb) => {
      const ctx = getRoomAndPeer(socket)
      if (!ctx) return cb('not in room')
      const producer = ctx.peer.getProducer(producerId)
      if (!producer) return cb('producer not found')
      await producer.pause()
      ctx.room.broadcastExcept(socket.id, 'peer:producer:paused', {
        peerId: socket.id, producerId,
      })
      cb(null)
    })

    socket.on('producer:resume', async ({ producerId }, cb) => {
      const ctx = getRoomAndPeer(socket)
      if (!ctx) return cb('not in room')
      const producer = ctx.peer.getProducer(producerId)
      if (!producer) return cb('producer not found')
      await producer.resume()
      ctx.room.broadcastExcept(socket.id, 'peer:producer:resumed', {
        peerId: socket.id, producerId,
      })
      cb(null)
    })

    // ── 7. Consumer 생성 (다른 참여자 구독) ─────────────────────
    socket.on('consumer:create', async ({ transportId, producerId, rtpCapabilities }, cb) => {
      try {
        const ctx = getRoomAndPeer(socket)
        if (!ctx) return cb('not in room')

        // RTP Capabilities 저장 (첫 consumer 요청 시)
        ctx.peer.rtpCapabilities = rtpCapabilities as RtpCapabilities

        // Producer의 소유자 Peer 찾기
        let producerPeer: Peer | undefined
        let producer: any
        for (const p of ctx.room.peerList) {
          producer = p.getProducer(producerId)
          if (producer) { producerPeer = p; break }
        }
        if (!producer || !producerPeer) return cb('producer not found')

        const consumer = await ctx.room.createConsumer(ctx.peer, producerPeer, producer)
        if (!consumer) return cb('cannot consume')

        ctx.peer.addConsumer(consumer)

        cb(null, {
          id: consumer.id,
          producerId: consumer.producerId,
          kind: consumer.kind,
          rtpParameters: consumer.rtpParameters,
          type: consumer.type,
          producerPaused: consumer.producerPaused,
        })
      } catch (err: any) {
        cb(err.message)
      }
    })

    // ── 8. Consumer resume ───────────────────────────────────────
    socket.on('consumer:resume', async ({ consumerId }, cb) => {
      const ctx = getRoomAndPeer(socket)
      if (!ctx) return cb('not in room')
      const consumer = ctx.peer.getConsumer(consumerId)
      if (!consumer) return cb('consumer not found')
      await consumer.resume()
      cb(null)
    })

    // ── 9. 룸 퇴장 / 연결 해제 ──────────────────────────────────
    const handleLeave = () => {
      const roomId = (socket.data as any)?.roomId
      if (!roomId) return
      const room = rooms.get(roomId)
      if (!room) return
      room.removePeer(socket.id)
      room.broadcastExcept(socket.id, 'peer:left', socket.id)
    }

    socket.on('room:leave', (cb) => {
      handleLeave()
      cb?.(null)
    })

    socket.on('disconnect', () => {
      handleLeave()
    })
  })
}
```

### 4.7 서버 진입점

```typescript
// apps/server/src/index.ts

import express from 'express'
import https from 'https'
import http from 'http'
import fs from 'fs'
import { Server } from 'socket.io'
import cors from 'cors'
import { createWorkerPool } from './sfu/mediasoupWorker'
import { registerSocketHandlers } from './signaling/socketHandlers'

async function main() {
  await createWorkerPool()

  const app = express()
  app.use(cors({ origin: process.env.WEB_URL || 'http://localhost:3000' }))
  app.use(express.json())

  // 헬스체크
  app.get('/health', (_, res) => res.json({ status: 'ok' }))

  // mediasoup은 HTTPS 필요 (로컬 개발 시 mkcert 인증서 사용)
  let server: https.Server | http.Server
  if (process.env.USE_TLS === 'true') {
    server = https.createServer({
      cert: fs.readFileSync(process.env.TLS_CERT!),
      key: fs.readFileSync(process.env.TLS_KEY!),
    }, app)
  } else {
    // 로컬 개발: HTTP (Chrome 플래그로 허용)
    server = http.createServer(app)
  }

  const io = new Server(server, {
    cors: { origin: '*' },
    transports: ['websocket'],
  })

  registerSocketHandlers(io)

  const PORT = Number(process.env.PORT) || 3001
  server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`)
  })
}

main().catch(console.error)
```

---

## 5. 클라이언트 (`apps/web`)

### 5.1 패키지 구성

```json
{
  "name": "web",
  "dependencies": {
    "next": "^16.x",
    "react": "^19.x",
    "mediasoup-client": "^3.x",
    "socket.io-client": "^4.x",
    "next-auth": "^5.x",
    "zustand": "^4.x",
    "tailwindcss": "^3.x",
    "@radix-ui/react-*": "latest",
    "clsx": "^2.x",
    "lucide-react": "^0.x"
  }
}
```

### 5.2 SFU 상태 관리 훅 (`useSFU.ts`)

```typescript
// apps/web/hooks/useSFU.ts
'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import * as mediasoupClient from 'mediasoup-client'
import { socket } from '@/lib/socket'

export interface RemoteStream {
  peerId: string
  displayName: string
  stream: MediaStream
  audioEnabled: boolean
  videoEnabled: boolean
}

export function useSFU(roomId: string, displayName: string) {
  const deviceRef = useRef<mediasoupClient.Device | null>(null)
  const sendTransportRef = useRef<mediasoupClient.Transport | null>(null)
  const recvTransportRef = useRef<mediasoupClient.Transport | null>(null)
  const producersRef = useRef<Map<string, mediasoupClient.Producer>>(new Map())
  const consumersRef = useRef<Map<string, mediasoupClient.Consumer>>(new Map())

  const [localStream, setLocalStream] = useState<MediaStream | null>(null)
  const [remoteStreams, setRemoteStreams] = useState<Map<string, RemoteStream>>(new Map())
  const [isConnected, setIsConnected] = useState(false)
  const [isMicOn, setIsMicOn] = useState(true)
  const [isCamOn, setIsCamOn] = useState(true)

  // ── 초기화 ────────────────────────────────────────────────────
  const joinRoom = useCallback(async () => {
    // 1. 미디어 스트림 획득
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
      audio: { echoCancellation: true, noiseSuppression: true, sampleRate: 48000 },
    })
    setLocalStream(stream)

    // 2. 룸 참여 → 기존 참여자 목록 수신
    const roomInfo = await emitWithAck('room:join', { roomId, displayName })

    // 3. Router RTP Capabilities 수신
    const routerCapabilities = await emitWithAck('router:capabilities', undefined)

    // 4. mediasoup Device 초기화
    const device = new mediasoupClient.Device()
    await device.load({ routerRtpCapabilities: routerCapabilities })
    deviceRef.current = device

    // 5. Send Transport 생성
    const sendTransportOptions = await emitWithAck('transport:create', { direction: 'send' })
    const sendTransport = device.createSendTransport(sendTransportOptions)
    sendTransportRef.current = sendTransport

    sendTransport.on('connect', async ({ dtlsParameters }, cb, errback) => {
      try {
        await emitWithAck('transport:connect', { transportId: sendTransport.id, dtlsParameters })
        cb()
      } catch (e: any) { errback(e) }
    })

    sendTransport.on('produce', async ({ kind, rtpParameters, appData }, cb, errback) => {
      try {
        const { producerId } = await emitWithAck('producer:create', {
          transportId: sendTransport.id, kind, rtpParameters, appData,
        })
        cb({ id: producerId })
      } catch (e: any) { errback(e) }
    })

    // 6. Recv Transport 생성
    const recvTransportOptions = await emitWithAck('transport:create', { direction: 'recv' })
    const recvTransport = device.createRecvTransport(recvTransportOptions)
    recvTransportRef.current = recvTransport

    recvTransport.on('connect', async ({ dtlsParameters }, cb, errback) => {
      try {
        await emitWithAck('transport:connect', { transportId: recvTransport.id, dtlsParameters })
        cb()
      } catch (e: any) { errback(e) }
    })

    // 7. 로컬 스트림 발행 (produce)
    const videoTrack = stream.getVideoTracks()[0]
    const audioTrack = stream.getAudioTracks()[0]

    if (videoTrack) {
      const videoProducer = await sendTransport.produce({
        track: videoTrack,
        encodings: [
          { rid: 'r0', maxBitrate: 100_000, scalabilityMode: 'S1T3' },
          { rid: 'r1', maxBitrate: 300_000, scalabilityMode: 'S1T3' },
          { rid: 'r2', maxBitrate: 900_000, scalabilityMode: 'S1T3' },
        ],
        codecOptions: { videoGoogleStartBitrate: 1000 },
      })
      producersRef.current.set('video', videoProducer)
    }

    if (audioTrack) {
      const audioProducer = await sendTransport.produce({ track: audioTrack })
      producersRef.current.set('audio', audioProducer)
    }

    // 8. 기존 참여자들의 Producer 구독
    for (const existingPeer of roomInfo.peers) {
      for (const producerInfo of existingPeer.producers) {
        await consumeProducer(existingPeer.id, existingPeer.displayName, producerInfo.id, recvTransport, device)
      }
    }

    setIsConnected(true)
  }, [roomId, displayName])

  // ── 새 Producer 구독 ─────────────────────────────────────────
  const consumeProducer = useCallback(async (
    peerId: string,
    displayName: string,
    producerId: string,
    recvTransport: mediasoupClient.Transport,
    device: mediasoupClient.Device,
  ) => {
    const consumerOptions = await emitWithAck('consumer:create', {
      transportId: recvTransport.id,
      producerId,
      rtpCapabilities: device.rtpCapabilities,
    })

    const consumer = await recvTransport.consume(consumerOptions)
    consumersRef.current.set(consumer.id, consumer)

    await emitWithAck('consumer:resume', { consumerId: consumer.id })

    // 해당 Peer의 MediaStream에 트랙 추가
    setRemoteStreams(prev => {
      const updated = new Map(prev)
      const existing = updated.get(peerId)
      if (existing) {
        existing.stream.addTrack(consumer.track)
      } else {
        const stream = new MediaStream([consumer.track])
        updated.set(peerId, {
          peerId, displayName, stream,
          audioEnabled: true, videoEnabled: true,
        })
      }
      return updated
    })
  }, [])

  // ── 소켓 이벤트 리스너 ────────────────────────────────────────
  useEffect(() => {
    socket.on('peer:joined', (peer) => {
      // 새 참여자가 들어왔을 때 아직 produce는 안 했으므로 대기
    })

    socket.on('peer:left', (peerId: string) => {
      setRemoteStreams(prev => {
        const updated = new Map(prev)
        updated.delete(peerId)
        return updated
      })
    })

    socket.on('peer:producer:new', async ({ peerId, producer }) => {
      if (!recvTransportRef.current || !deviceRef.current) return
      // TODO: displayName 조회 필요 (roomInfo에서 캐시)
      await consumeProducer(peerId, 'Unknown', producer.id, recvTransportRef.current, deviceRef.current)
    })

    return () => {
      socket.off('peer:joined')
      socket.off('peer:left')
      socket.off('peer:producer:new')
    }
  }, [consumeProducer])

  // ── 마이크 토글 ───────────────────────────────────────────────
  const toggleMic = useCallback(async () => {
    const audioProducer = producersRef.current.get('audio')
    if (!audioProducer) return
    if (audioProducer.paused) {
      await audioProducer.resume()
      emitWithAck('producer:resume', { producerId: audioProducer.id })
    } else {
      await audioProducer.pause()
      emitWithAck('producer:pause', { producerId: audioProducer.id })
    }
    setIsMicOn(prev => !prev)
  }, [])

  // ── 카메라 토글 ───────────────────────────────────────────────
  const toggleCam = useCallback(async () => {
    const videoProducer = producersRef.current.get('video')
    if (!videoProducer) return
    if (videoProducer.paused) {
      await videoProducer.resume()
      emitWithAck('producer:resume', { producerId: videoProducer.id })
    } else {
      await videoProducer.pause()
      emitWithAck('producer:pause', { producerId: videoProducer.id })
    }
    setIsCamOn(prev => !prev)
  }, [])

  // ── 룸 퇴장 ──────────────────────────────────────────────────
  const leaveRoom = useCallback(() => {
    socket.emit('room:leave', () => {})
    producersRef.current.forEach(p => p.close())
    consumersRef.current.forEach(c => c.close())
    sendTransportRef.current?.close()
    recvTransportRef.current?.close()
    localStream?.getTracks().forEach(t => t.stop())
    setLocalStream(null)
    setRemoteStreams(new Map())
    setIsConnected(false)
  }, [localStream])

  useEffect(() => {
    joinRoom()
    return () => { leaveRoom() }
  }, []) // eslint-disable-line

  return {
    localStream, remoteStreams,
    isConnected, isMicOn, isCamOn,
    toggleMic, toggleCam, leaveRoom,
  }
}

// Socket.io Promise wrapper
function emitWithAck<T>(event: string, data: any): Promise<T> {
  return new Promise((resolve, reject) => {
    socket.emit(event, data, (error: string | null, result: T) => {
      if (error) reject(new Error(error))
      else resolve(result)
    })
  })
}
```

### 5.3 Socket 싱글톤

```typescript
// apps/web/lib/socket.ts
import { io } from 'socket.io-client'

export const socket = io(process.env.NEXT_PUBLIC_SERVER_URL!, {
  transports: ['websocket'],
  autoConnect: false,
  auth: (cb) => {
    // JWT 토큰 자동 첨부
    const token = typeof window !== 'undefined'
      ? localStorage.getItem('auth-token')
      : undefined
    cb({ token })
  },
})
```

### 5.4 VideoGrid 컴포넌트

```tsx
// apps/web/app/room/[roomId]/components/VideoGrid.tsx
'use client'

import { useEffect, useRef } from 'react'
import { RemoteStream } from '@/hooks/useSFU'
import { clsx } from 'clsx'

interface Props {
  localStream: MediaStream | null
  remoteStreams: Map<string, RemoteStream>
  localDisplayName: string
}

function VideoTile({ stream, displayName, muted = false, isMuted = false, isVideoOff = false }:
  { stream: MediaStream | null; displayName: string; muted?: boolean; isMuted?: boolean; isVideoOff?: boolean }
) {
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream
    }
  }, [stream])

  return (
    <div className="relative bg-zinc-800 rounded-xl overflow-hidden aspect-video flex items-center justify-center">
      {isVideoOff ? (
        <div className="flex flex-col items-center gap-2">
          <div className="w-16 h-16 rounded-full bg-zinc-600 flex items-center justify-center text-2xl font-bold text-white">
            {displayName[0]?.toUpperCase()}
          </div>
          <span className="text-zinc-400 text-sm">{displayName}</span>
        </div>
      ) : (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={muted}
          className="w-full h-full object-cover"
        />
      )}
      <div className="absolute bottom-2 left-2 flex items-center gap-1 bg-black/50 rounded-md px-2 py-0.5">
        {isMuted && <span className="text-red-400 text-xs">🔇</span>}
        <span className="text-white text-xs">{displayName}</span>
      </div>
    </div>
  )
}

export function VideoGrid({ localStream, remoteStreams, localDisplayName }: Props) {
  const total = remoteStreams.size + 1
  const gridCols = total <= 1 ? 'grid-cols-1'
    : total <= 2 ? 'grid-cols-2'
    : total <= 4 ? 'grid-cols-2'
    : total <= 9 ? 'grid-cols-3'
    : 'grid-cols-4'

  return (
    <div className={clsx('grid gap-2 w-full h-full p-2', gridCols)}>
      <VideoTile
        stream={localStream}
        displayName={`${localDisplayName} (나)`}
        muted={true}
      />
      {Array.from(remoteStreams.values()).map(({ peerId, displayName, stream }) => (
        <VideoTile
          key={peerId}
          stream={stream}
          displayName={displayName}
        />
      ))}
    </div>
  )
}
```

### 5.5 ControlBar 컴포넌트

```tsx
// apps/web/app/room/[roomId]/components/ControlBar.tsx
'use client'

import { Mic, MicOff, Video, VideoOff, PhoneOff, ScreenShare, Settings } from 'lucide-react'
import { useRouter } from 'next/navigation'

interface Props {
  isMicOn: boolean
  isCamOn: boolean
  onToggleMic: () => void
  onToggleCam: () => void
  onLeave: () => void
  onScreenShare?: () => void
}

export function ControlBar({ isMicOn, isCamOn, onToggleMic, onToggleCam, onLeave, onScreenShare }: Props) {
  const router = useRouter()

  const handleLeave = () => {
    onLeave()
    router.push('/')
  }

  return (
    <div className="flex items-center justify-center gap-3 py-4 px-6 bg-zinc-900 border-t border-zinc-800">
      <ControlButton
        onClick={onToggleMic}
        active={!isMicOn}
        activeColor="bg-red-500"
        icon={isMicOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
        label={isMicOn ? '마이크 끄기' : '마이크 켜기'}
      />
      <ControlButton
        onClick={onToggleCam}
        active={!isCamOn}
        activeColor="bg-red-500"
        icon={isCamOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
        label={isCamOn ? '카메라 끄기' : '카메라 켜기'}
      />
      {onScreenShare && (
        <ControlButton
          onClick={onScreenShare}
          icon={<ScreenShare className="w-5 h-5" />}
          label="화면 공유"
        />
      )}
      <ControlButton
        onClick={handleLeave}
        active={true}
        activeColor="bg-red-600 hover:bg-red-700"
        icon={<PhoneOff className="w-5 h-5" />}
        label="나가기"
      />
    </div>
  )
}

function ControlButton({ onClick, active, activeColor, icon, label }:
  { onClick: () => void; active?: boolean; activeColor?: string; icon: React.ReactNode; label: string }
) {
  return (
    <button
      onClick={onClick}
      title={label}
      className={clsx(
        'flex flex-col items-center gap-1 p-3 rounded-xl transition-colors text-white',
        active ? activeColor : 'bg-zinc-700 hover:bg-zinc-600',
      )}
    >
      {icon}
      <span className="text-xs">{label}</span>
    </button>
  )
}
```

### 5.6 Room 페이지

```tsx
// apps/web/app/room/[roomId]/page.tsx
'use client'

import { useSFU } from '@/hooks/useSFU'
import { VideoGrid } from './components/VideoGrid'
import { ControlBar } from './components/ControlBar'
import { useSession } from 'next-auth/react'

interface Props {
  params: { roomId: string }
}

export default function RoomPage({ params }: Props) {
  const { data: session } = useSession()
  const displayName = session?.user?.name || 'Guest'

  const {
    localStream, remoteStreams,
    isConnected, isMicOn, isCamOn,
    toggleMic, toggleCam, leaveRoom,
  } = useSFU(params.roomId, displayName)

  if (!isConnected) {
    return (
      <div className="flex items-center justify-center h-screen bg-zinc-950 text-white">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
          <p>연결 중...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-screen bg-zinc-950">
      <div className="flex-1 overflow-hidden">
        <VideoGrid
          localStream={localStream}
          remoteStreams={remoteStreams}
          localDisplayName={displayName}
        />
      </div>
      <ControlBar
        isMicOn={isMicOn}
        isCamOn={isCamOn}
        onToggleMic={toggleMic}
        onToggleCam={toggleCam}
        onLeave={leaveRoom}
      />
    </div>
  )
}
```

---

## 6. 인증 (NextAuth.js v5)

```typescript
// apps/web/auth.ts
import NextAuth from 'next-auth'
import Google from 'next-auth/providers/google'
import Credentials from 'next-auth/providers/credentials'

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
    Credentials({
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      authorize: async (credentials) => {
        // DB에서 사용자 조회 및 비밀번호 검증
        // TODO: Prisma 연동
        return null
      },
    }),
  ],
  callbacks: {
    jwt: async ({ token, user }) => {
      if (user) token.id = user.id
      return token
    },
    session: async ({ session, token }) => {
      if (session.user) session.user.id = token.id as string
      return session
    },
  },
})
```

---

## 7. 로컬 개발 환경 설정

### mkcert로 로컬 HTTPS 인증서 생성

```bash
# macOS
brew install mkcert
mkcert -install
mkcert localhost 127.0.0.1 ::1

# apps/server/certs/ 폴더에 인증서 복사
mkdir -p apps/server/certs
mv localhost+2.pem apps/server/certs/cert.pem
mv localhost+2-key.pem apps/server/certs/key.pem
```

### Chrome 플래그 (HTTPS 없이 개발 시)

```
chrome://flags/#unsafely-treat-insecure-origin-as-secure
→ http://localhost:3001 추가
```

---

## 8. Phase 1 Task 체크리스트

### 인프라
- [x] pnpm monorepo 초기화
- [x] docker-compose.yml (PostgreSQL + Redis)
- [x] packages/shared 타입 정의
- [ ] 로컬 HTTPS 인증서 설정
- [ ] husky + lint-staged + commitlint 도입 (`.githooks` 대체 또는 보강)
- [ ] eslint + prettier 워크스페이스별 설정
- [x] TURN 통합 스캐폴딩 (`/api/ice-servers` + coturn `--profile turn`) — ADR-006

### 서버
- [x] mediasoup Worker Pool 구현
- [x] Room 클래스 구현
- [x] Peer 클래스 구현
- [x] Socket.io Signaling Handler 구현
- [x] Prisma 스키마 + 마이그레이션
- [x] 서버 진입점 (index.ts)
- [x] 헬스체크 엔드포인트
- [x] `/api/ice-servers` 엔드포인트 (TURN 단기 자격증명)

### 클라이언트
- [x] Next.js 16 프로젝트 스캐폴드
- [ ] NextAuth.js 인증 (Google OAuth)
- [ ] Socket 싱글톤 (lib/socket.ts)
- [ ] useSFU 훅 구현 (iceServers fetch + Device 초기화 포함)
- [ ] VideoGrid 컴포넌트
- [ ] ControlBar 컴포넌트
- [ ] Room 페이지 (app/room/[roomId]/page.tsx)
- [ ] 룸 생성/참여 랜딩 페이지

### 검증
- [ ] 1:1 영상통화 동작 확인
- [ ] 3인 이상 N:M 동작 확인
- [ ] 마이크/카메라 토글 동작 확인
- [ ] 참여자 입/퇴장 이벤트 확인
- [ ] 브라우저 탭 닫기 시 정리 확인

---

## 9. 알려진 주의사항

| 항목 | 내용 |
|------|------|
| HTTPS 필수 | getUserMedia()와 WebRTC는 보안 컨텍스트 필요. 로컬: mkcert 또는 Chrome 플래그 |
| mediasoup v3 | Node.js 18+ 필요. `npm install mediasoup`에서 네이티브 빌드 (cmake, gcc 필요) |
| RTC 포트 범위 | 방화벽에서 UDP 10000–10100 오픈 필요 (프로덕션) |
| Simulcast | Chrome/Edge만 지원. Firefox는 별도 설정 필요 |
| Worker 프로세스 | mediasoup Worker는 별도 프로세스. PM2나 systemd로 관리 권장 |
