import { config as loadDotenv } from 'dotenv'
import { z } from 'zod'

loadDotenv()

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(3001),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  WEB_URL: z.string().url().default('http://localhost:3000'),

  MEDIASOUP_LISTEN_IP: z.string().default('0.0.0.0'),
  MEDIASOUP_ANNOUNCED_IP: z.string().default('127.0.0.1'),
  MEDIASOUP_RTC_MIN_PORT: z.coerce.number().int().positive().default(10000),
  MEDIASOUP_RTC_MAX_PORT: z.coerce.number().int().positive().default(10100),

  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url().default('redis://localhost:6379'),

  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),

  // Phase 2 (수화 번역). Phase 1에서는 optional 처리.
  OPENAI_API_KEY: z.string().startsWith('sk-').optional(),

  USE_TLS: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  TLS_CERT: z.string().optional(),
  TLS_KEY: z.string().optional(),

  // ── TURN (coturn, REST API short-term credentials) ────────────
  // 모두 optional. 비어있으면 /api/ice-servers는 STUN만 반환 (로컬 dev OK).
  // 프로덕션에서는 반드시 설정.
  //
  // 예) TURN_URLS=turn:turn.example.com:3478?transport=udp,turn:turn.example.com:443?transport=tcp
  TURN_URLS: z
    .string()
    .optional()
    .transform((v) =>
      v
        ? v
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
    ),
  TURN_SECRET: z.string().min(32).optional(),
  TURN_TTL_SECONDS: z.coerce.number().int().positive().default(3600),
  TURN_REALM: z.string().default('sfu-mediapipe'),

  // 공개 STUN fallback (TURN 미설정 시에도 사용). 빈 문자열이면 비활성.
  STUN_URLS: z.string().default('stun:stun.l.google.com:19302'),
})

const parsed = schema.safeParse(process.env)

if (!parsed.success) {
  console.error('✗ Invalid environment variables:')
  console.error(parsed.error.flatten().fieldErrors)
  process.exit(1)
}

export const env = parsed.data
export type Env = typeof env
