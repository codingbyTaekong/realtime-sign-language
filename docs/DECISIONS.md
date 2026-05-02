# Architecture Decision Log

다음 세션에서 같은 토론을 반복하지 않도록 결정과 이유를 남깁니다.

---

## ADR-001: SFU로 mediasoup 선택

- **날짜**: 2026-05-02
- **결정**: WebRTC SFU로 `mediasoup v3` 채택
- **이유**:
  - N:M 화상회의에 가장 검증된 오픈소스 라이브러리
  - Worker 기반 멀티프로세싱 → 수평 확장 용이
  - Simulcast / SVC 지원 → 적응형 비트레이트
  - LiveKit, Janus 대비 더 낮은 추상화로 세밀한 제어 가능
- **대안**:
  - **LiveKit**: 더 빠른 개발, 하지만 수화 번역 같은 커스텀 데이터 채널 통합이 더 복잡
  - **Janus**: 플러그인 구조 복잡, TypeScript 친화적이지 않음
  - **Agora / Twilio**: 비용 예측 불가, 데이터 주권 이슈

---

## ADR-002: 수화 번역에 OpenAI Realtime API 사용

- **날짜**: 2026-05-02
- **결정**: 한국 수화 → 한국어 번역에 `gpt-4o-realtime` 모델 + 텍스트 modality 사용
- **이유**:
  - 별도의 KSL(한국 수어) 모델 학습 데이터셋 확보 어려움
  - LLM의 멀티모달 추론으로 landmark 시퀀스 → 자연어 번역 가능
  - 스트리밍 텍스트 출력 → 자막 UX 자연스러움
- **대안**:
  - **자체 KSL 모델 학습**: 데이터셋 부족, Phase 2 범위 초과
  - **Google Cloud Speech / Translate**: 수어 입력을 직접 받을 수 없음
- **리스크**: 비용 폭주 — 세션 라이프사이클 엄격 관리 (rules/openai-realtime.md 참조)

---

## ADR-003: 수화 인식 위치는 클라이언트 (브라우저 WASM)

- **날짜**: 2026-05-02
- **결정**: MediaPipe Holistic을 브라우저에서 WASM으로 실행, landmark만 서버 전송
- **이유**:
  - 카메라 영상 자체를 서버 전송 시 대역폭 부담 + 프라이버시 이슈
  - Landmark JSON은 ~수 KB 수준으로 가벼움
  - 브라우저 GPU 가속 (WebGL backend) 충분히 빠름 (30fps 가능)
- **대안**:
  - 서버에서 영상 디코딩 후 추론: GPU 서버 비용 ↑↑, latency ↑

---

## ADR-004: 모노레포 (pnpm workspaces)

- **날짜**: 2026-05-02
- **결정**: `pnpm` workspaces 기반 모노레포
- **이유**:
  - `apps/web` ↔ `apps/server` 공유 타입을 즉시 반영
  - `npm workspaces` 대비 디스크/속도 우수
  - Turborepo / Nx까지는 현 단계에서 과도
- **대안**: 멀티 레포 (web + server 분리) — 타입 동기화 부담 큼

---

## ADR-006: TURN 서버는 coturn + 단기 자격증명 + 별도 엔드포인트

- **날짜**: 2026-05-02
- **결정**:
  1. **TURN 운영**: 자체 호스팅 `coturn` (오픈소스). 로컬 dev에서는 미실행, 스테이징/프로덕션에서 활성.
  2. **자격증명**: 단기 자격증명 (REST API spec, draft-uberti-behave-turn-rest-00) — username = `<expiry>:<userId>`, password = base64(HMAC-SHA1(secret, username))
  3. **전달**: `GET /api/ice-servers` 별도 엔드포인트로 클라이언트가 fetch
- **이유**:
  - **coturn**: 운영 비용 통제 가능, 풀 컨트롤. Twilio 등 SaaS는 사용량 늘면 매우 비싸짐 (분당 과금)
  - **단기 자격증명**: 정적 자격증명은 노출 시 무한 과금 위험. 60분 만료로 노출 영향 제한.
  - **별도 엔드포인트**: 자격증명 만료 시 클라이언트 갱신 가능, 캐시 가능, 시그널링과 분리
- **대안**:
  - **Twilio Network Traversal**: 즉시 사용, SLA — 비용 예측 불가
  - **Cloudflare TURN**: 비교적 신규 서비스 — 충분한 검증 시간 필요
  - **정적 자격증명**: 단순 — 보안 리스크
  - **시그널링에 자격증명 임베드**: 1번에 받음 — 만료 처리 복잡
- **리스크**:
  - coturn 운영 부담 (인증서 갱신, 로그 모니터링)
  - 엔드포인트가 unauthenticated이면 자격증명 도용 가능 → Phase 5에서 인증 필수
- **현재 구현**:
  - Phase 1: 서버 env(`TURN_URLS`/`TURN_SECRET`) + `/api/ice-servers` + 클라이언트 통합 + docker-compose `--profile turn` 옵션
  - Phase 5: 실제 coturn 인스턴스 배포 + TLS + 모니터링

---

## ADR-005: Next.js 16 + App Router

- **날짜**: 2026-05-02
- **결정**: Next.js 16 (최신 안정 v16.2.2 기준), App Router 사용
- **이유**:
  - Turbopack 기본 활성 (개발 속도)
  - Server Actions / RSC 활용 가능
  - NextAuth.js v5 호환
- **주요 변경(15→16)**:
  - `experimental.turbopack` → 최상위 `turbopack`
  - `experimental.ppr` / `dynamicIO` → `cacheComponents`
  - `skipMiddlewareUrlNormalize` → `skipProxyUrlNormalize`

---

## 작성 형식 (새 결정 추가 시)

```
## ADR-NNN: 한 줄 결정 요약
- **날짜**: YYYY-MM-DD
- **결정**: 무엇을
- **이유**: 왜
- **대안**: 검토했던 다른 선택지
- **리스크**: 알려진 단점/주의점 (있을 때만)
```
