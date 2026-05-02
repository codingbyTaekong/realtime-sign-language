# Current Phase Status

> 이 파일은 새 Claude 세션 시작 시 자동으로 컨텍스트에 주입됩니다.
> 작업 시작/종료 시 항상 이 파일을 갱신하세요.

## 현재 Phase

**Phase 1 — SFU 기반 N:M 화상채팅** (진행 중)
- 작업 브랜치: `phase1/init-monorepo`

## 진행 상황 (인프라)

- ✅ 아키텍처 문서 / Phase 1 상세 계획 작성
- ✅ `.claude/rules` (7개) + `.claude/hooks` (5개) 등록
- ✅ git 규칙/훅 등록, 첫 커밋 생성
- ✅ pnpm 모노레포 스캐폴드 (workspace 루트, packages/shared, apps/server, apps/web)
- ✅ TypeScript 5.7 strict 베이스 설정
- ✅ Tailwind v3 + Pretendard / Next.js 16 + Turbopack 설정
- ✅ Prisma 6 스키마 (User / Room / RoomMember / Recording)
- ✅ docker-compose.yml (Postgres 16 + Redis 7)
- ✅ packages/shared 시그널링 타입 정의

## 진행 상황 (코드)

### 서버
- ✅ `pnpm install` 완료, mediasoup native build 성공
- ✅ Postgres + Redis up (docker compose), Prisma migrate init 적용
- ✅ mediasoup Worker Pool (`src/sfu/mediasoupWorker.ts`) — round-robin 부하분산, died 시 자동 respawn
- ✅ Room 클래스 (`src/sfu/Room.ts`) — Router + Transport/Consumer 생성, broadcast
- ✅ Peer 클래스 (`src/sfu/Peer.ts`) — Producer/Consumer/Transport 캡슐화
- ✅ RoomRegistry (`src/sfu/RoomRegistry.ts`) — 룸 메모리 관리 + auto-cleanup
- ✅ Signaling Handler (`src/signaling/socketHandlers.ts`) — 모든 ClientToServerEvents 핸들링
- ✅ index.ts 와이어링, /health 엔드포인트 동작 확인 (Worker 12개 부팅 검증)
- ✅ TURN 통합 (ADR-006): `/api/ice-servers` 엔드포인트 (HMAC-SHA1 단기 자격증명),
  `IceServerConfig` shared 타입, coturn docker-compose `--profile turn`,
  `infra/coturn/turnserver.conf` (use-auth-secret 모드)

### 클라이언트
- ✅ Socket 싱글톤 (`lib/socket.ts`) — typed Socket + Promise 기반 ack helper
- ✅ iceServers 헬퍼 (`lib/iceServers.ts`) — TTL 캐시 포함
- ✅ useSFU 훅 (`hooks/useSFU.ts`) — Device + 양방향 transport + Simulcast produce + 동적 consume + peer 이름 추적
- ✅ VideoTile / VideoGrid / ControlBar / Lobby / RoomClient
- ✅ Room 페이지 (`app/room/[roomId]/page.tsx`) — Next.js 16 비동기 params
- ⬜ NextAuth 인증 (현재는 임시 Lobby에서 displayName 입력)

### 인프라 마무리
- ⬜ mkcert 로컬 HTTPS 인증서 (localhost는 보안 컨텍스트라 HTTP로도 getUserMedia 동작)
- ✅ Prisma 마이그레이션 (init 적용 완료)
- ⬜ husky + lint-staged + commitlint (선택)

### 검증
- ✅ 타입체크 전 워크스페이스 통과
- ✅ /room/demo 200 OK (Lobby 정상 렌더)
- ✅ 2탭 N:M 영상통화 정상 동작 (Chrome 검증 완료)
- ✅ 마이크/카메라 토글 양방향 동기화
- ✅ 참여/퇴장 이벤트 정상

## Phase 1 완료 ✓

브랜치: `phase1/init-monorepo` (총 7커밋)
- 모노레포 / 규칙 / hooks / git 컨벤션
- mediasoup Worker pool / Room / Peer / Signaling
- TURN ice-servers 엔드포인트 + coturn 프로파일
- 클라이언트 useSFU + VideoGrid / ControlBar / Lobby / RoomClient
- 디버깅 픽스 3건 (codec PT, signaling 멱등화, StrictMode race)

## 다음 Phase 2 — 수화 번역

준비 작업:
- `OPENAI_API_KEY` 발급 + `apps/server/.env` 등록
- MediaPipe Holistic WASM 의존성 결정 (브라우저 vs 서버)
- 서버 OpenAI Realtime 릴레이 모듈 설계 (`src/signlang/`)
- 클라이언트 landmark 전송 hook (`apps/web/hooks/useSignLang.ts`)
- 자막 오버레이 컴포넌트

## 다음 작업

**사용자 측에서 먼저 할 것**:
1. `corepack enable && corepack prepare pnpm@9.15.0 --activate` (또는 `npm i -g pnpm`)
2. `brew install mkcert nss && mkcert -install`
3. (Docker Desktop 실행 중인지 확인)

준비 끝나면 Claude가 이어서 처리:
1. `pnpm install` (mediasoup native build 포함)
2. `docker compose up -d`
3. `pnpm -F server prisma migrate dev --name init`
4. mediasoup Worker Pool 코드 구현 (다음 커밋)

## 마지막 변경

- 2026-05-02: 모노레포 스캐폴딩 완료, 첫 커밋 (`05d9702`) 생성. pnpm 설치 후 의존성 설치 단계로 진입 예정.

## 참고 문서

- 전체 아키텍처: `docs/architecture-overview.md`
- Phase 1 (SFU 기반): `docs/phase1-sfu-foundation.md`
- 의사결정 로그: `docs/DECISIONS.md`
- 용어집: `docs/GLOSSARY.md`
