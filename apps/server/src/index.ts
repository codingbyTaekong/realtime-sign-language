// Phase 1 entry point. mediasoup Worker pool + Express + Socket.io.
// 실제 SFU 로직은 phase1/sfu/* 모듈에서 구현. 여기서는 부트스트랩만.

import express from 'express'
import http from 'node:http'
import https from 'node:https'
import fs from 'node:fs'
import cors from 'cors'
import { Server as IoServer } from 'socket.io'
import type { ClientToServerEvents, ServerToClientEvents } from '@sfu-mediapipe/shared'
import { env } from './config/env'
import { logger } from './config/logger'

async function main(): Promise<void> {
  const app = express()
  app.use(cors({ origin: env.WEB_URL, credentials: true }))
  app.use(express.json())

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', uptime: process.uptime() })
  })

  const server: http.Server | https.Server = env.USE_TLS
    ? https.createServer(
        {
          cert: fs.readFileSync(env.TLS_CERT!),
          key: fs.readFileSync(env.TLS_KEY!),
        },
        app,
      )
    : http.createServer(app)

  const io = new IoServer<ClientToServerEvents, ServerToClientEvents>(server, {
    cors: { origin: env.WEB_URL, credentials: true },
    transports: ['websocket'],
  })

  // TODO(phase1): mediasoup Worker pool 초기화 + signaling handlers 등록
  io.on('connection', (socket) => {
    logger.info({ socketId: socket.id }, 'socket connected (placeholder)')
    socket.on('disconnect', (reason) => {
      logger.info({ socketId: socket.id, reason }, 'socket disconnected')
    })
  })

  server.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, tls: env.USE_TLS, env: env.NODE_ENV },
      'server listening',
    )
  })

  const shutdown = (signal: string): void => {
    logger.info({ signal }, 'shutting down')
    io.close()
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(1), 5000).unref()
  }

  process.on('SIGINT', () => shutdown('SIGINT'))
  process.on('SIGTERM', () => shutdown('SIGTERM'))
}

main().catch((err) => {
  logger.fatal({ err }, 'server bootstrap failed')
  process.exit(1)
})
