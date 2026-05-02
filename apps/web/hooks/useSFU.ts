'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import * as mediasoupClient from 'mediasoup-client'
import type { PeerInfo, ProducerInfo } from '@sfu-mediapipe/shared'
import { emitWithAck, socket } from '@/lib/socket'
import { fetchIceServers } from '@/lib/iceServers'

export interface RemoteStream {
  peerId: string
  displayName: string
  stream: MediaStream
  audioPaused: boolean
  videoPaused: boolean
}

export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'error'

interface UseSFUResult {
  localStream: MediaStream | null
  remoteStreams: Map<string, RemoteStream>
  status: ConnectionStatus
  error: string | null
  isMicOn: boolean
  isCamOn: boolean
  toggleMic: () => Promise<void>
  toggleCam: () => Promise<void>
  leave: () => void
}

// Simulcast encodings — 3 layers (180p/360p/720p).
// rules/mediasoup-service.md: 변경 금지.
// scalabilityMode는 W3C 표준 DOM 타입에 아직 없어 mediasoup-client 자체 타입 사용.
const VIDEO_ENCODINGS: mediasoupClient.types.RtpEncodingParameters[] = [
  { rid: 'r0', maxBitrate: 100_000, scalabilityMode: 'S1T3' },
  { rid: 'r1', maxBitrate: 300_000, scalabilityMode: 'S1T3' },
  { rid: 'r2', maxBitrate: 900_000, scalabilityMode: 'S1T3' },
]

export function useSFU(roomId: string, displayName: string): UseSFUResult {
  // ── 상태 ────────────────────────────────────────────────────
  const [localStream, setLocalStream] = useState<MediaStream | null>(null)
  const [remoteStreams, setRemoteStreams] = useState<Map<string, RemoteStream>>(new Map())
  const [status, setStatus] = useState<ConnectionStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const [isMicOn, setIsMicOn] = useState(true)
  const [isCamOn, setIsCamOn] = useState(true)

  // ── Refs (mediasoup-client 객체들) ───────────────────────────
  const deviceRef = useRef<mediasoupClient.types.Device | null>(null)
  const sendTransportRef = useRef<mediasoupClient.types.Transport | null>(null)
  const recvTransportRef = useRef<mediasoupClient.types.Transport | null>(null)
  const audioProducerRef = useRef<mediasoupClient.types.Producer | null>(null)
  const videoProducerRef = useRef<mediasoupClient.types.Producer | null>(null)
  const consumersRef = useRef<Map<string, mediasoupClient.types.Consumer>>(new Map())

  // peerId → displayName 매핑 (peer:producer:new 이벤트에서 이름 조회용)
  const peerNamesRef = useRef<Map<string, string>>(new Map())

  // 세션 카운터: join() 매 호출마다 ++로 식별자 부여.
  // leave()도 ++ 하여 in-flight join 체인이 isStale()을 통해 자기 자신이
  // 더 이상 활성 세션이 아님을 감지하고 조용히 bail.
  // React StrictMode 이중 마운트가 사이드 이펙트 두 번 일으키는 것 방지.
  const sessionRef = useRef(0)

  // ── 헬퍼: peer의 producer를 consume ──────────────────────────
  const consumeProducer = useCallback(
    async (peerId: string, producerInfo: ProducerInfo): Promise<void> => {
      const recvTransport = recvTransportRef.current
      const device = deviceRef.current
      if (!recvTransport || !device) return

      try {
        const consumerOptions = await emitWithAck('consumer:create', {
          transportId: recvTransport.id,
          producerId: producerInfo.id,
          rtpCapabilities: device.rtpCapabilities,
        })

        const consumer = await recvTransport.consume({
          id: consumerOptions.id,
          producerId: consumerOptions.producerId,
          kind: consumerOptions.kind,
          rtpParameters: consumerOptions.rtpParameters as mediasoupClient.types.RtpParameters,
        })

        consumersRef.current.set(consumer.id, consumer)

        // 서버는 paused:true로 consumer 생성 → 클라이언트 ready 후 resume.
        await emitWithAck('consumer:resume', { consumerId: consumer.id })

        // 해당 peer의 MediaStream에 트랙 추가.
        setRemoteStreams((prev) => {
          const updated = new Map(prev)
          const existing = updated.get(peerId)
          const displayName = peerNamesRef.current.get(peerId) ?? 'Unknown'

          if (existing) {
            existing.stream.addTrack(consumer.track)
            updated.set(peerId, {
              ...existing,
              audioPaused: producerInfo.kind === 'audio' ? producerInfo.paused : existing.audioPaused,
              videoPaused: producerInfo.kind === 'video' ? producerInfo.paused : existing.videoPaused,
            })
          } else {
            const stream = new MediaStream([consumer.track])
            updated.set(peerId, {
              peerId,
              displayName,
              stream,
              audioPaused: producerInfo.kind === 'audio' ? producerInfo.paused : false,
              videoPaused: producerInfo.kind === 'video' ? producerInfo.paused : false,
            })
          }

          return updated
        })
      } catch (err) {
        console.error('[useSFU] consumeProducer failed:', err)
      }
    },
    [],
  )

  // ── 메인 join 시퀀스 ─────────────────────────────────────────
  const join = useCallback(async (): Promise<void> => {
    // 이 join 호출의 세션 식별자 캡쳐. 이후 await마다 sessionRef와 비교해
    // 자기 자신이 더 이상 active 세션이 아니면 (= leave 또는 재호출 발생)
    // 모든 사이드 이펙트 스킵하고 조용히 종료.
    const mySession = ++sessionRef.current
    const isStale = (): boolean => mySession !== sessionRef.current

    setStatus('connecting')
    setError(null)

    try {
      // 1. 카메라/마이크 권한
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30 },
        },
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          sampleRate: 48000,
        },
      })
      if (isStale()) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      setLocalStream(stream)

      // 2. iceServers fetch (TURN 단기 자격증명 포함)
      const { iceServers } = await fetchIceServers()
      if (isStale()) return

      // 3. socket 연결
      if (!socket.connected) {
        socket.connect()
        await new Promise<void>((resolve, reject) => {
          const onConnect = (): void => {
            socket.off('connect_error', onError)
            resolve()
          }
          const onError = (err: Error): void => {
            socket.off('connect', onConnect)
            reject(err)
          }
          socket.once('connect', onConnect)
          socket.once('connect_error', onError)
        })
        if (isStale()) return
      }

      // 4. 룸 참여 → 기존 참여자 목록 수신
      const roomInfo = await emitWithAck('room:join', { roomId, displayName })
      if (isStale()) return
      for (const peer of roomInfo.peers) {
        peerNamesRef.current.set(peer.id, peer.displayName)
      }

      // 5. Router RTP capabilities → Device 초기화
      const routerCapabilities = await emitWithAck('router:capabilities')
      if (isStale()) return
      const device = new mediasoupClient.Device()
      await device.load({
        routerRtpCapabilities: routerCapabilities as mediasoupClient.types.RtpCapabilities,
      })
      if (isStale()) return
      deviceRef.current = device

      // 6. SendTransport 생성 + 이벤트 핸들러
      const sendOptions = await emitWithAck('transport:create', { direction: 'send' })
      if (isStale()) return
      const sendTransport = device.createSendTransport({
        id: sendOptions.id,
        iceParameters: sendOptions.iceParameters as mediasoupClient.types.IceParameters,
        iceCandidates: sendOptions.iceCandidates as mediasoupClient.types.IceCandidate[],
        dtlsParameters: sendOptions.dtlsParameters as mediasoupClient.types.DtlsParameters,
        iceServers,
      })
      sendTransportRef.current = sendTransport

      sendTransport.on('connect', ({ dtlsParameters }, cb, errback) => {
        emitWithAck('transport:connect', {
          transportId: sendTransport.id,
          dtlsParameters,
        })
          .then(() => cb())
          .catch((e: Error) => errback(e))
      })

      sendTransport.on('connectionstatechange', (state) => {
        console.log(`[useSFU] sendTransport state: ${state}`)
      })

      sendTransport.on('produce', ({ kind, rtpParameters, appData }, cb, errback) => {
        emitWithAck('producer:create', {
          transportId: sendTransport.id,
          kind,
          rtpParameters,
          appData,
        })
          .then((res) => cb({ id: res.producerId }))
          .catch((e: Error) => errback(e))
      })

      // 7. RecvTransport 생성
      const recvOptions = await emitWithAck('transport:create', { direction: 'recv' })
      if (isStale()) {
        sendTransport.close()
        return
      }
      const recvTransport = device.createRecvTransport({
        id: recvOptions.id,
        iceParameters: recvOptions.iceParameters as mediasoupClient.types.IceParameters,
        iceCandidates: recvOptions.iceCandidates as mediasoupClient.types.IceCandidate[],
        dtlsParameters: recvOptions.dtlsParameters as mediasoupClient.types.DtlsParameters,
        iceServers,
      })
      recvTransportRef.current = recvTransport

      recvTransport.on('connect', ({ dtlsParameters }, cb, errback) => {
        emitWithAck('transport:connect', {
          transportId: recvTransport.id,
          dtlsParameters,
        })
          .then(() => cb())
          .catch((e: Error) => errback(e))
      })

      recvTransport.on('connectionstatechange', (state) => {
        console.log(`[useSFU] recvTransport state: ${state}`)
      })

      // 8. 로컬 스트림 produce (Simulcast for video)
      const audioTrack = stream.getAudioTracks()[0]
      const videoTrack = stream.getVideoTracks()[0]

      if (audioTrack) {
        const audioProducer = await sendTransport.produce({ track: audioTrack })
        if (isStale()) {
          audioProducer.close()
          return
        }
        audioProducerRef.current = audioProducer
      }

      if (videoTrack) {
        const videoProducer = await sendTransport.produce({
          track: videoTrack,
          encodings: VIDEO_ENCODINGS,
          codecOptions: { videoGoogleStartBitrate: 1000 },
        })
        if (isStale()) {
          videoProducer.close()
          return
        }
        videoProducerRef.current = videoProducer
      }

      // 9. 기존 참여자들의 Producer 구독
      for (const peer of roomInfo.peers) {
        for (const producerInfo of peer.producers) {
          await consumeProducer(peer.id, producerInfo)
          if (isStale()) return
        }
      }

      if (isStale()) return
      setStatus('connected')
    } catch (err) {
      if (isStale()) return // stale session 에러는 무시
      console.error('[useSFU] join failed:', err)
      setError(err instanceof Error ? err.message : String(err))
      setStatus('error')
    }
  }, [roomId, displayName, consumeProducer])

  // ── 나가기 / 정리 ────────────────────────────────────────────
  const leave = useCallback((): void => {
    // in-flight join 무효화. 이후 그 체인의 isStale()이 true 반환 → 사이드 이펙트 차단.
    sessionRef.current++

    audioProducerRef.current?.close()
    videoProducerRef.current?.close()
    audioProducerRef.current = null
    videoProducerRef.current = null

    for (const consumer of consumersRef.current.values()) consumer.close()
    consumersRef.current.clear()

    sendTransportRef.current?.close()
    recvTransportRef.current?.close()
    sendTransportRef.current = null
    recvTransportRef.current = null

    deviceRef.current = null

    setLocalStream((prev) => {
      prev?.getTracks().forEach((t) => t.stop())
      return null
    })
    setRemoteStreams(new Map())
    peerNamesRef.current.clear()

    if (socket.connected) {
      socket.emit('room:leave', () => undefined)
      socket.disconnect()
    }

    setStatus('idle')
  }, [])

  // ── 마이크 / 카메라 토글 ─────────────────────────────────────
  const toggleMic = useCallback(async (): Promise<void> => {
    const producer = audioProducerRef.current
    if (!producer) return
    if (producer.paused) {
      producer.resume()
      await emitWithAck('producer:resume', { producerId: producer.id })
      setIsMicOn(true)
    } else {
      producer.pause()
      await emitWithAck('producer:pause', { producerId: producer.id })
      setIsMicOn(false)
    }
  }, [])

  const toggleCam = useCallback(async (): Promise<void> => {
    const producer = videoProducerRef.current
    if (!producer) return
    if (producer.paused) {
      producer.resume()
      await emitWithAck('producer:resume', { producerId: producer.id })
      setIsCamOn(true)
    } else {
      producer.pause()
      await emitWithAck('producer:pause', { producerId: producer.id })
      setIsCamOn(false)
    }
  }, [])

  // ── 소켓 이벤트 리스너 ───────────────────────────────────────
  useEffect(() => {
    const onPeerJoined = (peer: PeerInfo): void => {
      peerNamesRef.current.set(peer.id, peer.displayName)
      // produce 시점에 'peer:producer:new' 이벤트로 추가됨 → 여기선 이름만 등록.
    }

    const onPeerLeft = (peerId: string): void => {
      setRemoteStreams((prev) => {
        const updated = new Map(prev)
        const removed = updated.get(peerId)
        removed?.stream.getTracks().forEach((t) => t.stop())
        updated.delete(peerId)
        return updated
      })
      peerNamesRef.current.delete(peerId)
    }

    const onNewProducer = ({
      peerId,
      producer,
    }: {
      peerId: string
      producer: ProducerInfo
    }): void => {
      void consumeProducer(peerId, producer)
    }

    const onProducerClosed = ({
      peerId,
      producerId,
    }: {
      peerId: string
      producerId: string
    }): void => {
      // 해당 producer의 consumer를 찾아 close.
      for (const [consumerId, consumer] of consumersRef.current) {
        if (consumer.producerId === producerId) {
          consumer.close()
          consumersRef.current.delete(consumerId)
          break
        }
      }
      // 만약 peer의 모든 producer가 close 되면 RemoteStream에서 빈 트랙 정리는 다음 단계.
      void peerId
    }

    const onProducerPaused = ({
      peerId,
      producerId,
    }: {
      peerId: string
      producerId: string
    }): void => {
      updatePausedState(peerId, producerId, true)
    }

    const onProducerResumed = ({
      peerId,
      producerId,
    }: {
      peerId: string
      producerId: string
    }): void => {
      updatePausedState(peerId, producerId, false)
    }

    const updatePausedState = (peerId: string, producerId: string, paused: boolean): void => {
      // consumerId → kind 조회
      let kind: 'audio' | 'video' | null = null
      for (const consumer of consumersRef.current.values()) {
        if (consumer.producerId === producerId) {
          kind = consumer.kind
          break
        }
      }
      if (!kind) return

      setRemoteStreams((prev) => {
        const existing = prev.get(peerId)
        if (!existing) return prev
        const updated = new Map(prev)
        updated.set(peerId, {
          ...existing,
          audioPaused: kind === 'audio' ? paused : existing.audioPaused,
          videoPaused: kind === 'video' ? paused : existing.videoPaused,
        })
        return updated
      })
    }

    socket.on('peer:joined', onPeerJoined)
    socket.on('peer:left', onPeerLeft)
    socket.on('peer:producer:new', onNewProducer)
    socket.on('peer:producer:closed', onProducerClosed)
    socket.on('peer:producer:paused', onProducerPaused)
    socket.on('peer:producer:resumed', onProducerResumed)

    return () => {
      socket.off('peer:joined', onPeerJoined)
      socket.off('peer:left', onPeerLeft)
      socket.off('peer:producer:new', onNewProducer)
      socket.off('peer:producer:closed', onProducerClosed)
      socket.off('peer:producer:paused', onProducerPaused)
      socket.off('peer:producer:resumed', onProducerResumed)
    }
  }, [consumeProducer])

  // ── join on mount ────────────────────────────────────────────
  useEffect(() => {
    void join()
    return () => {
      leave()
    }
    // join/leave는 ref + state 기반이라 deps 비움 OK (linter는 무시).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return {
    localStream,
    remoteStreams,
    status,
    error,
    isMicOn,
    isCamOn,
    toggleMic,
    toggleCam,
    leave,
  }
}
