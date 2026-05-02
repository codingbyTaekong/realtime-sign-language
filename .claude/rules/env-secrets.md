# Environment Variables & Secrets

## 절대 금지

- **시크릿(OpenAI key, JWT secret, OAuth client secret, DB password) 코드/문서/커밋 평문 작성 금지**
- **`.env` 파일 git 커밋 금지** (`.gitignore`에 등록)
- **시크릿 노출 발견 즉시 키 회전(rotate) + git history 삭제**

## Next.js 환경변수 규칙

- `NEXT_PUBLIC_*` 접두사 → 클라이언트 번들에 포함됨 (공개)
- 접두사 없음 → 서버사이드 전용 (Node.js 런타임에서만 접근)
- **`NEXT_PUBLIC_` 없는 env를 클라이언트 코드(`'use client'` 또는 hooks/components)에서 참조 금지**
- 위반 시 빌드는 통과해도 `undefined`가 되어 런타임 폭발

## .env.example 동기화

- 새 env 추가 시 **반드시 `.env.example`에 동시 추가** (값은 placeholder)
- `apps/server/.env.example`, `apps/web/.env.example` 각각 별도 관리
- 다른 세션 / 새 개발자 셋업이 가능해야 함

## 시크릿 카테고리

| 시크릿 | 위치 | 노출되면 안 되는 이유 |
|--------|------|----------------------|
| `OPENAI_API_KEY` | `apps/server/.env` | 무한 과금 |
| `JWT_SECRET` | `apps/server/.env` | 인증 우회 가능 |
| `NEXTAUTH_SECRET` | `apps/web/.env.local` | 세션 위조 가능 |
| `GOOGLE_CLIENT_SECRET` | `apps/web/.env.local` | OAuth 도용 |
| `DATABASE_URL` (with password) | `apps/server/.env` | DB 직접 접근 |
| `S3_SECRET_ACCESS_KEY` | `apps/server/.env` | 파일 탈취/삭제 |

## 공개 가능 (NEXT_PUBLIC_ OK)

| 변수 | 예시 |
|------|------|
| `NEXT_PUBLIC_SERVER_URL` | API 엔드포인트 |
| `NEXT_PUBLIC_TURN_SERVER_URL` | TURN 서버 (필요 시) |
| `NEXT_PUBLIC_APP_VERSION` | 빌드 버전 |

## 로컬 개발 환경

- `.env.local`은 git ignore (개발자 개인 설정)
- `.env`는 commit (값 없는 placeholder만)
- 시크릿은 1Password / Doppler / 팀 공유 vault 통해 전달

## 런타임 검증

- 서버 시작 시 필수 env 누락 검증 (예: zod schema)
- 누락 시 즉시 throw + 명확한 에러 메시지

```typescript
// apps/server/src/config/env.ts
import { z } from 'zod'

const envSchema = z.object({
  PORT: z.string().default('3001'),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  JWT_SECRET: z.string().min(32),
  OPENAI_API_KEY: z.string().startsWith('sk-'),
  // ...
})

export const env = envSchema.parse(process.env)
```
