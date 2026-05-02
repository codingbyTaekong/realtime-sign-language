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
