'use client'

import type { IceServersResponse } from '@sfu-mediapipe/shared'

const SERVER_URL = process.env.NEXT_PUBLIC_SERVER_URL ?? 'http://localhost:3001'

interface CachedEntry {
  data: IceServersResponse
  expiresAt: number
}

let cache: CachedEntry | null = null

// /api/ice-servers fetch + TTL 캐시.
// 서버가 ttlSeconds로 자격증명 만료 시간을 알려주므로,
// 만료 ~30초 전에는 무효화하여 다음 호출 시 재발급.
export async function fetchIceServers(): Promise<IceServersResponse> {
  const now = Date.now()

  if (cache && cache.expiresAt > now) {
    return cache.data
  }

  const res = await fetch(`${SERVER_URL}/api/ice-servers`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  })

  if (!res.ok) {
    throw new Error(`failed to fetch ice servers: ${res.status}`)
  }

  const data = (await res.json()) as IceServersResponse

  // ttlSeconds=0 → 자격증명 없음 (STUN만), 캐시 의미 없지만 일관성 위해 1분 캐시.
  // 그 외는 만료 30초 전까지 유효.
  const ttlMs = data.ttlSeconds > 0 ? (data.ttlSeconds - 30) * 1000 : 60_000
  cache = { data, expiresAt: now + Math.max(ttlMs, 30_000) }

  return data
}

export function invalidateIceServersCache(): void {
  cache = null
}
