// GET /api/ice-servers
//
// coturn의 단기 자격증명 방식 (REST API spec, draft-uberti-behave-turn-rest-00):
//   - username = "<expiry-unix>:<userId>"
//   - password = base64(HMAC-SHA1(TURN_SECRET, username))
//   - coturn 쪽 설정: use-auth-secret + static-auth-secret=<TURN_SECRET>
//
// 클라이언트는 응답을 RTCPeerConnection.iceServers (mediasoup-client transport
// option) 에 그대로 전달. ttlSeconds 만료 전에 재요청.
//
// 보안: Phase 1은 unauthenticated. Phase 5에서 auth 필수.
// 자격증명 노출 시 TURN bandwidth 비용 폭주 가능 → rate-limit 도입 검토.

import { createHmac } from 'node:crypto'
import { Router } from 'express'
import type { IceServerConfig, IceServersResponse } from '@sfu-mediapipe/shared'
import { env } from '../config/env.js'
import { logger } from '../config/logger.js'

export const iceServersRouter: Router = Router()

iceServersRouter.get('/api/ice-servers', (req, res) => {
  const iceServers: IceServerConfig[] = []

  // 1) STUN (자격증명 없음)
  if (env.STUN_URLS) {
    const stunUrls = env.STUN_URLS.split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    if (stunUrls.length > 0) {
      iceServers.push({ urls: stunUrls })
    }
  }

  // 2) TURN (단기 자격증명)
  let ttlSeconds = 0
  if (env.TURN_URLS.length > 0 && env.TURN_SECRET) {
    const ttl = env.TURN_TTL_SECONDS
    const expiry = Math.floor(Date.now() / 1000) + ttl
    // userId가 있으면 audit용으로 username에 포함 (인증 도입 후).
    // 현재는 anon.
    const userId = (req.query.userId as string | undefined) ?? 'anon'
    const username = `${expiry}:${userId}`
    const credential = createHmac('sha1', env.TURN_SECRET).update(username).digest('base64')

    iceServers.push({
      urls: env.TURN_URLS,
      username,
      credential,
    })
    ttlSeconds = ttl

    logger.debug({ userId, expiry }, 'issued TURN short-term credential')
  }

  const body: IceServersResponse = { iceServers, ttlSeconds }
  res.json(body)
})
