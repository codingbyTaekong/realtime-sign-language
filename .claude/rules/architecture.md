# Architecture & Module Boundaries

## 모노레포 경계

```
apps/web        ←→  packages/shared  ←→  apps/server
       (직접 import 금지 — packages/shared 경유만 허용)
```

- `apps/web` 코드는 `apps/server` 파일을 절대 import 금지
- `apps/server` 코드는 `apps/web` 파일을 절대 import 금지
- 양쪽이 공유하는 타입/상수는 `packages/shared`에 두고 import

## 패키지 사용 영역 (혼동 주의)

| 패키지 | 사용 가능 위치 |
|--------|----------------|
| `mediasoup` | **`apps/server`만** (서버 사이드 네이티브) |
| `mediasoup-client` | **`apps/web`만** (브라우저 WebRTC) |
| `socket.io` | `apps/server`만 |
| `socket.io-client` | `apps/web`만 |

두 패키지의 API 시그니처가 비슷해서 혼동 매우 쉬움. 잘못 import 하면 빌드는 통과해도 런타임 즉시 폭발.

## Socket.io 이벤트

- 이벤트 타입은 **반드시** `packages/shared/types/signaling.ts`에 정의
- handler / emit 호출부에 인라인 타입 금지
- 이벤트명 컨벤션: `domain:action` (kebab-case)
  - 좋음: `room:join`, `peer:left`, `producer:create`, `sign:translation`
  - 나쁨: `joinRoom`, `peerLeft`, `createProducer`

## 새 socket 이벤트 추가 시 동시 수정 4곳

1. `packages/shared/types/signaling.ts` — 타입 정의
2. `apps/server/src/signaling/socketHandlers.ts` — 서버 handler
3. `apps/web/hooks/useSFU.ts` (또는 해당 hook) — 클라 호출
4. `docs/phase{N}-*.md` — 체크리스트

하나라도 빠지면 다른 세션에서 디버깅 불가능.

## 파일 배치

- 비즈니스 컴포넌트: `apps/web/app/{route}/components/`
- 재사용 hook: `apps/web/hooks/`
- shadcn/ui primitives: `apps/web/components/ui/` (절대 비즈니스 로직 섞지 않기)
- 서버 도메인 클래스: `apps/server/src/{domain}/` (sfu, signaling, signlang, recording, whiteboard)
