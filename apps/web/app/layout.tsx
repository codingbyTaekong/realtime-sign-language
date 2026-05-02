import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'sfu-mediapipe',
  description: '수화 번역을 지원하는 화상회의',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  )
}
