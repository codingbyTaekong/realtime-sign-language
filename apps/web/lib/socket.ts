'use client'

import { io, type Socket } from 'socket.io-client'
import type { ClientToServerEvents, ServerToClientEvents } from '@sfu-mediapipe/shared'

export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>

const SERVER_URL = process.env.NEXT_PUBLIC_SERVER_URL ?? 'http://localhost:3001'

// 모듈 싱글톤. autoConnect: false → 룸 참여 시점에 연결.
// 새 페이지 마운트 시마다 재사용.
export const socket: AppSocket = io(SERVER_URL, {
  transports: ['websocket'],
  autoConnect: false,
  reconnection: true,
  reconnectionAttempts: 5,
  reconnectionDelay: 1000,
})

// Promise 기반 ack helper.
// rules/architecture.md: Socket.io는 ack 콜백 패턴 — 모든 server handler가 (error, data?) 형식으로 응답.
export function emitWithAck<E extends keyof ClientToServerEvents>(
  event: E,
  ...args: ClientToServerEventArgs<E>
): Promise<ClientToServerEventResult<E>> {
  return new Promise((resolve, reject) => {
    const callback = (error: string | null, data?: unknown): void => {
      if (error) reject(new Error(error))
      else resolve(data as ClientToServerEventResult<E>)
    }
    // socket.io의 emit은 가변 인자라 우회 캐스트 필요.
    ;(socket.emit as (e: string, ...rest: unknown[]) => unknown)(event, ...args, callback)
  })
}

// 헬퍼 타입: 이벤트별 인자/응답 추론
type ClientToServerEventArgs<E extends keyof ClientToServerEvents> = ClientToServerEvents[E] extends (
  ...args: infer A
) => unknown
  ? A extends [...infer Rest, (error: string | null, data?: infer _D) => void]
    ? Rest
    : A
  : never

type ClientToServerEventResult<E extends keyof ClientToServerEvents> = ClientToServerEvents[E] extends (
  ...args: infer A
) => unknown
  ? A extends [...infer _Rest, (error: string | null, data?: infer D) => void]
    ? D extends undefined
      ? void
      : D
    : void
  : void
