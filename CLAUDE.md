# sfu-mediapipe — Project Rules

MediaPipe + OpenAI Realtime API + mediasoup 기반 N:M SFU 화상채팅 솔루션.

## 작업 시작 전 항상 확인
- @docs/CURRENT_PHASE.md — 현재 진행 중인 Phase / Task
- @docs/architecture-overview.md — 전체 아키텍처
- @docs/phase1-sfu-foundation.md — Phase 1 상세 계획

## 규칙 파일 (모두 강제)

@.claude/rules/architecture.md
@.claude/rules/mediasoup-service.md
@.claude/rules/openai-realtime.md
@.claude/rules/design-tokens.md
@.claude/rules/env-secrets.md
@.claude/rules/workflow.md
@.claude/rules/git-commits.md

## 핵심 용어

@docs/GLOSSARY.md

## 의사결정 로그

@docs/DECISIONS.md

---

## 빠른 참조

| 영역 | 패키지/위치 |
|------|------------|
| 서버 SFU | `apps/server` (mediasoup) |
| 클라이언트 | `apps/web` (Next.js 16, mediasoup-client) |
| 공유 타입 | `packages/shared` |
| 개발 인프라 | `docker-compose.yml` (Postgres + Redis) |

## 패키지 매니저

`pnpm` (workspace). 워크스페이스 지정 필수: `pnpm -F server add <pkg>`, `pnpm -F web add <pkg>`.

## 작업 단위

작업은 항상 **Phase 단위**로 진행. 현재 Phase가 끝나기 전 다음 Phase 코드 금지.
