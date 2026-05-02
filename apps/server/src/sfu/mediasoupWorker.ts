import * as mediasoup from 'mediasoup'
import os from 'node:os'
import { env } from '../config/env.js'
import { logger } from '../config/logger.js'

// ── Codec 설정 (mediasoup Router에 사용) ─────────────────────────
// VP8/VP9/H264 + Opus.
// 변경 시 클라이언트 mediasoup-client의 Device.load와 호환성 확인 필수.
// preferredPayloadType은 mediasoup이 런타임에 자동 할당하지만 TS 3.15+ 타입은 필수로 요구.
// 명시적 값으로 표준 WebRTC dynamic 범위(96–127)에서 부여한다.
export const MEDIA_CODECS: mediasoup.types.RtpCodecCapability[] = [
  {
    kind: 'audio',
    mimeType: 'audio/opus',
    preferredPayloadType: 100,
    clockRate: 48000,
    channels: 2,
  },
  {
    kind: 'video',
    mimeType: 'video/VP8',
    preferredPayloadType: 101,
    clockRate: 90000,
    parameters: {
      'x-google-start-bitrate': 1000,
    },
  },
  {
    kind: 'video',
    mimeType: 'video/VP9',
    preferredPayloadType: 102,
    clockRate: 90000,
    parameters: {
      'profile-id': 2,
      'x-google-start-bitrate': 1000,
    },
  },
  {
    kind: 'video',
    mimeType: 'video/h264',
    preferredPayloadType: 103,
    clockRate: 90000,
    parameters: {
      'packetization-mode': 1,
      'profile-level-id': '4d0032',
      'level-asymmetry-allowed': 1,
      'x-google-start-bitrate': 1000,
    },
  },
]

interface PoolEntry {
  worker: mediasoup.types.Worker
  routerCount: number
}

const pool: PoolEntry[] = []

const NUM_WORKERS = Math.max(os.cpus().length, 2)

async function spawnWorker(): Promise<mediasoup.types.Worker> {
  const worker = await mediasoup.createWorker({
    logLevel: env.NODE_ENV === 'production' ? 'warn' : 'debug',
    logTags: ['info', 'ice', 'dtls', 'rtp', 'srtp', 'rtcp'],
    rtcMinPort: env.MEDIASOUP_RTC_MIN_PORT,
    rtcMaxPort: env.MEDIASOUP_RTC_MAX_PORT,
  })

  worker.on('died', (error) => {
    logger.error({ pid: worker.pid, err: error }, 'mediasoup worker died — respawning')
    const idx = pool.findIndex((entry) => entry.worker === worker)
    if (idx !== -1) pool.splice(idx, 1)
    // 살아있는 다른 Router들의 Room이 손상됐을 수 있음 → Room 측에서
    // 'workerclose' 이벤트(아래에서 router 단에서 자동 emit) 처리.
    void respawnWorker()
  })

  return worker
}

async function respawnWorker(): Promise<void> {
  try {
    const worker = await spawnWorker()
    pool.push({ worker, routerCount: 0 })
    logger.info({ pid: worker.pid }, 'mediasoup worker respawned')
  } catch (err) {
    logger.fatal({ err }, 'failed to respawn worker')
  }
}

export async function createWorkerPool(): Promise<void> {
  for (let i = 0; i < NUM_WORKERS; i++) {
    const worker = await spawnWorker()
    pool.push({ worker, routerCount: 0 })
  }
  logger.info({ count: NUM_WORKERS }, 'mediasoup worker pool ready')
}

// ── Worker 선택 (round-robin by routerCount) ─────────────────────
// 부하 분산: 가장 적은 Router를 가진 Worker에 새 Room 할당.
export function getLeastLoadedWorker(): PoolEntry {
  if (pool.length === 0) throw new Error('mediasoup worker pool is empty')

  let chosen = pool[0]!
  for (const entry of pool) {
    if (entry.routerCount < chosen.routerCount) chosen = entry
  }
  return chosen
}

export function incrementRouterCount(worker: mediasoup.types.Worker): void {
  const entry = pool.find((e) => e.worker === worker)
  if (entry) entry.routerCount += 1
}

export function decrementRouterCount(worker: mediasoup.types.Worker): void {
  const entry = pool.find((e) => e.worker === worker)
  if (entry && entry.routerCount > 0) entry.routerCount -= 1
}

export function getWorkerStats(): Array<{ pid: number; routers: number }> {
  return pool.map((e) => ({ pid: e.worker.pid ?? -1, routers: e.routerCount }))
}

export async function shutdownWorkerPool(): Promise<void> {
  await Promise.all(pool.map((e) => e.worker.close()))
  pool.length = 0
}
