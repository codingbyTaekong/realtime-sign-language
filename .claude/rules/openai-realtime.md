# OpenAI Realtime API & 수화 번역 규칙

**비용 사고가 가장 잦은 영역.** 모든 규칙은 비용/보안 가드.

## API 키 관리 (절대 위반 금지)

- **`OPENAI_API_KEY`는 `apps/server`의 환경변수만** — 클라이언트 코드에 절대 등장 금지
- **클라이언트에서 OpenAI 직접 호출 금지** — 무조건 서버 릴레이 통과
- 위반 시: API 키 노출 → 무한 과금 사고

## 세션 라이프사이클 (비용 핵심)

- **OpenAI Realtime 세션은 사용자가 수화 모드 ON일 때만 open**
- **수화 모드 OFF / 룸 퇴장 / 소켓 disconnect 즉시 close**
- **Idle 타임아웃 60초** — 60초간 landmark 입력 없으면 세션 자동 close
- **사용자별 세션 1개 제한** — 중복 open 시 기존 close 후 재생성
- 룸이 비면(`room.isEmpty`) 모든 OpenAI 세션 강제 close

## Landmark 페이로드 검증 (서버 사이드)

OpenAI로 forward하기 전에 반드시:
- 페이로드 크기 제한 (예: 단일 chunk ≤ 50KB)
- 전송 빈도 제한 (peer당 ≤ 10 chunks/sec)
- 정상 형식 검증 (leftHand/rightHand/pose 좌표 배열 + 타입 체크)
- 위반 시 즉시 drop, 해당 peer rate-limit 적용

이유: 클라이언트가 의도/실수로 대량 전송 시 비용 폭주.

## 번역 결과 브로드캐스트

- 번역 결과는 **본인 제외 룸 내 전체** peer에게 broadcast
  - 본인은 자기 번역을 보지 않음 (중복/잡음 방지)
- 이벤트: `sign:translation` (`packages/shared/types`에 정의된 타입만 사용)
- 페이로드: `{ fromPeerId, text, timestamp }`

## 모델 / 모드 설정

- 모델: `gpt-4o-realtime-preview` (또는 출시된 정식 버전)
- modalities: `["text"]` 만 사용 (audio modality는 비용 ↑↑, 현재 단계 불필요)
- instructions: 한국 수화 번역 컨텍스트 명시

## 비용 모니터링

- 서버에서 OpenAI 사용량 로그 (peer별 / 룸별 / 일별 토큰)
- 일일 사용량 임계치 초과 시 자동 차단 또는 알림
- `apps/server/src/signlang/CostGuard.ts` (또는 동등 모듈)에서 중앙 관리

## 수화 ON/OFF UI

- 토글은 즉각 반응 — 클라이언트 즉시 landmark 송신 중단
- OFF 상태에서는 카메라 프레임에 MediaPipe 추론도 멈춤 (배터리/CPU 절약)
