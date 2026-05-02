# Commit Rules — Conventional Commits

모든 커밋은 아래 규칙 준수. 위반 시 `commit-msg` git hook이 차단함.

## 형식

```
<type>(<scope>): <subject>

<body>            # 선택, 필요 시

<footer>          # 선택 (BREAKING CHANGE, Closes #123 등)
```

## type (필수, 11개 중 1개)

| type | 용도 |
|------|------|
| `feat` | 새 기능 추가 |
| `fix` | 버그 수정 |
| `refactor` | 동작 변화 없는 코드 개선 |
| `perf` | 성능 개선 |
| `docs` | 문서만 변경 |
| `style` | 포맷/세미콜론 등 (코드 의미 변화 없음) |
| `test` | 테스트 추가/수정 |
| `chore` | 빌드/도구/의존성 등 |
| `ci` | CI 설정 변경 |
| `build` | 빌드 시스템 변경 |
| `revert` | 이전 커밋 되돌리기 |

## scope (권장, 도메인 명시)

| scope | 영역 |
|-------|------|
| `sfu` | mediasoup Worker / Router / Transport |
| `signaling` | Socket.io 시그널링 |
| `signlang` | 수화 인식 / OpenAI 번역 |
| `recording` | 녹화 서비스 |
| `whiteboard` | 화이트보드 |
| `docshare` | 문서 공유 |
| `auth` | 인증 (NextAuth) |
| `web` | 프론트엔드 일반 |
| `server` | 백엔드 일반 |
| `shared` | packages/shared |
| `ui` | 디자인 토큰 / UI primitive |
| `infra` | docker, env, scripts |
| `db` | Prisma 스키마 / 마이그레이션 |

scope를 정하기 어려우면 생략 가능. 단 두 영역 이상 걸치면 scope 없이 작성.

## subject (필수)

- **소문자**로 시작
- **명령형**: "add" (O), "added" / "adds" (X)
- **마침표 없음**
- **70자 미만** (type/scope 포함 전체)
- **한국어 가능** (단 영문 type/scope 유지)

## body (선택)

- WHY를 적는다 — WHAT은 diff로 충분
- 72자 wrap
- subject와 빈 줄 1개로 구분

## footer (선택)

- `BREAKING CHANGE: <설명>` — 호환성 깨질 때 (의미 큼)
- `Closes #N`, `Refs #N` — 이슈 연결
- `Co-Authored-By: ...` — 공동 작업

## 좋은 예

```
feat(sfu): add Worker pool with round-robin assignment

CPU 코어 수만큼 Worker를 미리 생성하고, 새 Room 생성 시
가장 routerCount가 적은 Worker에 할당한다. 단일 Worker 부하 집중 방지.
```

```
fix(signaling): emit ack on transport:connect failure

이전에는 connect 실패 시 throw로 끝나서 클라이언트가 영원히
ack 대기. ack callback에 error.message 전달하도록 수정.

Closes #14
```

```
docs(phase1): mark mediasoup worker pool task complete
```

```
chore(infra): pin mediasoup to 3.14.x
```

## 나쁜 예 (차단됨)

| 메시지 | 문제 |
|--------|------|
| `update code` | type 없음 |
| `feat: Added new feature.` | 대문자 시작 + 과거형 + 마침표 |
| `fix` | subject 너무 짧음, "fix"는 type이지 subject 아님 |
| `wip` | 의미 없음 |
| `feat(sfu): 매우 길고 길고 길고 길고 길고 길고 길고 긴 메시지...` | 70자 초과 |

## 커밋 단위

- **한 task = 한 커밋** 권장
- 여러 영역 동시 변경 시 가능한 분리 커밋
- "and" 들어가면 분리 신호

## Phase 작업 흐름과 연결

코드 변경 + `docs/phase{N}-*.md` 체크리스트 갱신은 **같은 커밋**에 묶기.
체크리스트 변경만 따로 커밋하지 말 것 (히스토리 추적 불편).

## Co-author (Claude 작업 시)

Claude가 작성한 커밋은 footer에 다음 추가:
```
Co-Authored-By: Claude Sonnet 4.6 (1M context) <noreply@anthropic.com>
```
