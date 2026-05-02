// SFU 서버 진입점.
// mediasoup Worker pool + Express + Socket.io 기동.

import express from 'express'
import http from 'node:http'
import https from 'node:https'
import fs from 'node:fs'
import cors from 'cors'
import { Server as IoServer } from 'socket.io'
import type { ClientToServerEvents, ServerToClientEvents } from '@sfu-mediapipe/shared'
import { env } from './config/env.js'
import { logger } from './config/logger.js'
import { iceServersRouter } from './routes/iceServers.js'
import { createWorkerPool, getWorkerStats, shutdownWorkerPool } from './sfu/mediasoupWorker.js'
import { roomRegistry } from './sfu/RoomRegistry.js'
import { registerSocketHandlers } from './signaling/socketHandlers.js'

async function main(): Promise<void> {
  await createWorkerPool()

  const app = express()
  app.use(cors({ origin: env.WEB_URL, credentials: true }))
  app.use(express.json())

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      uptime: process.uptime(),
      rooms: roomRegistry.size,
      workers: getWorkerStats(),
    })
  })

  app.use(iceServersRouter)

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
    pingInterval: 25_000,
    pingTimeout: 20_000,
  })

  registerSocketHandlers(io)

  server.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, tls: env.USE_TLS, env: env.NODE_ENV },
      'server listening',
    )
  })

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, 'shutting down')
    io.close()
    roomRegistry.closeAll()
    await shutdownWorkerPool()
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(1), 5000).unref()
  }

  process.on('SIGINT', () => void shutdown('SIGINT'))
  process.on('SIGTERM', () => void shutdown('SIGTERM'))
}

main().catch((err) => {
  logger.fatal({ err }, 'server bootstrap failed')
  process.exit(1)
})
