# Workflow & Progress Tracking

## Phase 단위 작업

- 작업은 항상 **Phase 단위로 진행**
- 현재 Phase의 모든 task가 끝나기 **전**에 다음 Phase 코드 작성 **금지**
- 예외: 다음 Phase에서 사용할 공통 타입/유틸은 가능 (단, 현재 Phase에서 실제로 쓰일 때만)

## docs/CURRENT_PHASE.md (단일 진실의 출처)

- 현재 Phase / 진행 중인 task / 마지막 작업 내용을 한 페이지로 유지
- **새 세션 시작 시 자동으로 컨텍스트에 주입됨** (`.claude/hooks/inject-phase.sh`)
- 작업 시작/종료 시 항상 갱신

## 체크리스트 갱신

- `docs/phase{N}-*.md`의 체크리스트가 진실의 기준
- 코드 수정 시 체크리스트도 동시 갱신 (커밋 단위로)
- 새 task 발견 시 체크리스트에 추가 후 작업 시작

## 새 socket 이벤트 추가 시 4곳 동시 수정 (반복 강조)

1. `packages/shared/types/signaling.ts`
2. `apps/server/src/signaling/socketHandlers.ts`
3. `apps/web/hooks/useSFU.ts` (또는 호출 hook)
4. `docs/phase{N}-*.md` 체크리스트

## 의사결정 로그 (DECISIONS.md)

- 아키텍처 / 기술 선택 / 트레이드오프 결정은 `docs/DECISIONS.md`에 기록
- 형식: 날짜 / 결정 / 이유 / 대안 / 누가
- 다음 세션이 같은 토론 반복하지 않도록 함

## 커밋 컨벤션

- Conventional Commits 형식: `feat:`, `fix:`, `refactor:`, `docs:`, `chore:`, `test:`
- scope 권장: `feat(sfu):`, `feat(signlang):`, `feat(web):`, `feat(server):`
- 커밋 단위는 작게 (한 task = 한 커밋 권장)

## 브랜치 전략

- `main` — 안정 / 배포 가능
- `phase{N}/{feature}` — 작업 브랜치 (예: `phase1/mediasoup-worker`)
- PR로 main 머지

## 테스트

- Phase 1: 수동 테스트 (2 brower tabs)
- Phase 2 이후: 핵심 로직 단위 테스트 (Vitest)
- E2E는 Phase 5에서 Playwright

## 로깅

- 서버: `pino` (구조화 JSON 로그)
- `console.log` 금지 (프로덕션 로그 오염)
- 로그 레벨: `trace | debug | info | warn | error | fatal`
- 시크릿/PII는 로그에 절대 출력 금지

## 작업 종료 직전 체크

- 변경된 워크스페이스 lint 통과 확인
- TypeScript 타입 에러 없음 (`pnpm type-check`)
- `docs/CURRENT_PHASE.md` 갱신
- 다음 세션이 어디서 이어 작업할지 명확하게
