# SFU 화상채팅 솔루션 — 전체 아키텍처

## 프로젝트 개요

MediaPipe와 OpenAI Realtime API를 활용한 N:M SFU 방식 화상채팅 솔루션.
Zoom / Google Meet 수준의 기능 + 수화 실시간 번역 브로드캐스팅.

---

## 전체 아키텍처

```
**TURN 폴백** (NAT/방화벽 사용자): 클라이언트가 `GET /api/ice-servers`로
단기 자격증명 받아 RTCPeerConnection의 iceServers로 전달.
직접 연결 실패 시 coturn으로 자동 relay.

```
┌─────────────────────────────────────────────────────────────────┐
│                          CLIENT (Browser)                        │
│                                                                  │
│  ┌──────────┐  ┌──────────────┐  ┌──────────┐  ┌────────────┐  │
│  │ Video UI │  │  Whiteboard  │  │  DocShare│  │  Sign Lang │  │
│  │(React)   │  │  (tldraw)    │  │  (PDF.js)│  │  Overlay   │  │
│  └────┬─────┘  └──────┬───────┘  └────┬─────┘  └─────┬──────┘  │
│       │               │               │               │          │
│  ┌────▼───────────────▼───────────────▼───────────────▼──────┐  │
│  │              WebRTC + Socket.io Client Layer               │  │
│  └────────────────────────────┬───────────────────────────────┘  │
│                               │                                  │
│  ┌────────────────────────────▼───────────────────────────────┐  │
│  │     MediaPipe Holistic (WASM, runs in-browser)             │  │
│  │     - 21 hand landmarks × 2 hands                          │  │
│  │     - 33 pose landmarks                                     │  │
│  │     - 468 face landmarks                                    │  │
│  └────────────────────────────────────────────────────────────┘  │
└──────────────────────────────┬──────────────────────────────────┘
                               │ WSS / HTTPS
┌──────────────────────────────▼──────────────────────────────────┐
│                         SERVER LAYER                             │
│                                                                  │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │              SFU Core (mediasoup v3)                      │   │
│  │  Router → [Producers] → [Consumers]                       │   │
│  │  Simulcast (3 layers) + Opus audio                        │   │
│  └──────────────────────────────────────────────────────────┘   │
│                                                                  │
│  ┌──────────────┐  ┌───────────────┐  ┌──────────────────────┐  │
│  │  Signaling   │  │  Sign Lang    │  │  Recording Service   │  │
│  │  Server      │  │  Relay        │  │  (FFmpeg + S3)        │  │
│  │  (Socket.io) │  │  (WS→OpenAI)  │  │                       │  │
│  └──────────────┘  └───────┬───────┘  └──────────────────────┘  │
│                             │                                    │
│  ┌──────────────┐  ┌────────▼──────┐  ┌──────────────────────┐  │
│  │  Whiteboard  │  │  OpenAI       │  │  PostgreSQL + Redis   │  │
│  │  Sync (CRDT) │  │  Realtime API │  │  (rooms, users, logs) │  │
│  └──────────────┘  └───────────────┘  └──────────────────────┘  │
│                                                                  │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │   coturn (TURN/STUN, --profile turn)                      │   │
│  │   ↑ 단기 자격증명 (HMAC-SHA1 of expiry:userId)            │   │
│  │   GET /api/ice-servers ← 클라이언트가 만료 전 갱신 fetch │   │
│  └──────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────┘
```

---

## 기술 스택

| 계층 | 기술 | 선택 이유 |
|------|------|-----------|
| Frontend | Next.js 16 + TypeScript | SSR, App Router, 타입 안전성 |
| UI | Tailwind CSS + shadcn/ui | 빠른 UI 구성 |
| WebRTC SFU | mediasoup v3 | N:M, Simulcast, 서버사이드 라우팅 |
| 실시간 통신 | Socket.io v4 | Signaling + 데이터 채널 |
| 수화 인식 | MediaPipe Holistic (WASM) | 브라우저 내 추론, 지연 최소화 |
| AI 번역 | OpenAI Realtime API (gpt-4o-realtime) | 스트리밍 텍스트 출력 |
| 화이트보드 | tldraw v3 | 오픈소스, 협업 지원 |
| 문서 공유 | PDF.js + Fabric.js | PDF 렌더링 + 어노테이션 |
| 녹화 | mediasoup-recording + FFmpeg | 서버사이드 믹싱 |
| DB | PostgreSQL + Prisma ORM | 구조화 데이터 |
| Cache/Pub-Sub | Redis | Room state, 세션, 브로드캐스트 |
| 파일 저장 | AWS S3 / MinIO | 녹화, 문서 |
| 인증 | NextAuth.js | JWT + OAuth |
| 컨테이너 | Docker + docker-compose | 개발 환경 |

---

## 디렉토리 구조

```
sfu-mediapipe/
├── apps/
│   ├── web/                          # Next.js Frontend
│   │   ├── app/
│   │   │   ├── (auth)/
│   │   │   ├── room/[roomId]/
│   │   │   │   ├── page.tsx
│   │   │   │   ├── components/
│   │   │   │   │   ├── VideoGrid.tsx
│   │   │   │   │   ├── ControlBar.tsx
│   │   │   │   │   ├── Whiteboard.tsx
│   │   │   │   │   ├── DocViewer.tsx
│   │   │   │   │   └── SignLangOverlay.tsx
│   │   │   │   └── hooks/
│   │   │   │       ├── useSFU.ts
│   │   │   │       ├── useMediaPipe.ts
│   │   │   │       └── useSignLang.ts
│   │   └── lib/
│   │       ├── mediasoup-client.ts
│   │       └── socket.ts
│   │
│   └── server/                       # Node.js Backend
│       ├── src/
│       │   ├── sfu/
│       │   │   ├── mediasoupWorker.ts
│       │   │   ├── Room.ts
│       │   │   └── Peer.ts
│       │   ├── signaling/
│       │   │   └── socketHandlers.ts
│       │   ├── signlang/
│       │   │   ├── LandmarkProcessor.ts
│       │   │   └── OpenAIRealtimeRelay.ts
│       │   ├── recording/
│       │   │   └── RecordingService.ts
│       │   ├── whiteboard/
│       │   │   └── WhiteboardSync.ts
│       │   └── index.ts
│       └── package.json
│
├── packages/
│   └── shared/
│       └── types/
│           ├── signaling.ts
│           └── signlang.ts
│
├── docker-compose.yml
└── package.json
```

---

## 수화 번역 파이프라인

```
[카메라] → [MediaPipe Holistic (WASM, 30fps)]
              ↓
     [Landmark 데이터 추출]
     {
       leftHand: [21 × {x,y,z}],
       rightHand: [21 × {x,y,z}],
       pose: [33 × {x,y,z,visibility}]
     }
              ↓ (WebSocket, 100ms 간격 청크)
     [서버: LandmarkProcessor]
     - 프레임 버퍼링 (2초 슬라이딩 윈도우)
     - 정규화
     - JSON → 텍스트 프롬프트 변환
              ↓
     [OpenAI Realtime API (gpt-4o-realtime)]
              ↓ (streaming delta)
     [번역 텍스트 스트리밍]
              ↓ (Socket.io broadcast)
     [룸 내 전체 참여자 SignLangOverlay 표시]
```

---

## 구현 Phase

| Phase | 내용 | 기간 |
|-------|------|------|
| Phase 1 | SFU 기반 N:M 화상채팅 기반 | 3주 |
| Phase 2 | 수화 번역 모드 | 2주 |
| Phase 3 | 녹화 기능 | 1.5주 |
| Phase 4 | 화이트보드 + 문서 공유 | 2주 |
| Phase 5 | 안정화 & 배포 | 1주 |

---

## 주요 리스크

| 리스크 | 대응책 |
|--------|--------|
| mediasoup 서버 부하 | 멀티 Worker + 수평 확장 |
| MediaPipe 프레임 드롭 | rAF 조절, 해상도 다운샘플링 |
| OpenAI Realtime API 비용 | 수화 ON 상태에서만 세션 유지 |
| 한국 수화 인식 정확도 | 프롬프트 엔지니어링 + 이후 fine-tuning |
| 브라우저 호환성 | Chrome/Edge 우선 (WASM 필수) |
| 녹화 용량 | 서버사이드 해상도 제한 + S3 lifecycle |
