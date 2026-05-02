# Design Tokens & UI Rules

## 다크 테마 기본

- 화상회의 UX 표준 — 다크 테마가 기본
- 라이트 테마는 Phase 5 이후 (지금은 신경 쓰지 않음)
- 배경 기본값: `bg-zinc-950` (페이지) / `bg-zinc-900` (패널) / `bg-zinc-800` (타일)

## 색상 사용 규칙

- **하드코딩 hex 색상값 금지** (예: `#1a1a1a`, `rgb(...)`)
- Tailwind 토큰만 사용 (예: `bg-zinc-900`, `text-blue-500`)
- 시맨틱 컬러는 `tailwind.config.ts`에 정의 후 사용:
  - `primary` — 액션 버튼 (예: 룸 참여)
  - `danger` — 마이크/캠 OFF, 나가기, 녹화중
  - `success` — 연결됨, 녹화 가능
  - `muted` — 비활성, placeholder

## 비디오 타일

- **항상 16:9 비율 유지** (`aspect-video` 클래스)
- 둥근 모서리: `rounded-xl`
- 카메라 OFF 시 이니셜 아바타 표시 (`bg-zinc-600` 원형, 첫 글자)
- 음소거 표시: 좌하단 `🔇` 아이콘 + displayName

## 컨트롤 버튼

- **반드시 `aria-label`과 `title` 모두 지정** (접근성 — 수화 사용자 대상이므로 매우 중요)
- 활성 상태(예: 마이크 OFF)는 `bg-red-500`로 시각화
- 일반 상태는 `bg-zinc-700 hover:bg-zinc-600`
- 위험 액션(나가기)은 `bg-red-600 hover:bg-red-700`

## 자막 / 수화 번역 오버레이

- 번역 결과 표시는 화면 하단 중앙 고정
- 검은색 반투명 배경 + 흰색 텍스트 (`bg-black/60 text-white`)
- 발화자 이름 prefix (예: "지훈: 안녕하세요")
- fade-in/fade-out 애니메이션, 5초 후 자동 사라짐

## i18n / 텍스트

- **UI 텍스트 한국어 기본**
- i18n 도입 시 `ko`를 default locale로
- 코드 내 한글 직접 작성 OK (지금 단계). i18n 도입 시 key로 추출
- 영문 expected: `Mic`, `Cam`, `Leave` 같은 짧은 컨트롤은 영문 라벨도 허용

## shadcn/ui 컴포넌트

- 위치: `apps/web/components/ui/` 만
- 비즈니스 로직 절대 섞지 않기 — 순수 UI primitive 유지
- 비즈니스 컴포넌트(`VideoGrid`, `ControlBar` 등)는 `apps/web/app/{route}/components/`

## 폰트

- 시스템 폰트 스택 (Pretendard 또는 default)
- 코드 영역(없음 예정이지만): `font-mono`

## 반응형

- Phase 1~4: 데스크톱 우선 (1280px 이상)
- 모바일은 Phase 5에서 별도 작업

## 아이콘

- `lucide-react` 사용 (heroicons 등 다른 라이브러리 도입 금지)
- 크기 기본 `w-5 h-5`
