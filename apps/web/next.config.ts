import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Next.js 16: turbopack moved from experimental to top-level.
  turbopack: {},
  // Phase 4에서 PPR + cache 적극 활용 시 cacheComponents: true 활성화 검토.
  transpilePackages: ['@sfu-mediapipe/shared'],
}

export default nextConfig
