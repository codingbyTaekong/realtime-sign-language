import { RoomClient } from './components/RoomClient'

// Next.js 16: dynamic params는 Promise. await 필요.
export default async function RoomPage({
  params,
}: {
  params: Promise<{ roomId: string }>
}) {
  const { roomId } = await params
  return <RoomClient roomId={roomId} />
}
