# mediasoup Service Layer Rules

mediasoup는 디버깅이 매우 어려운 라이브러리. 아래 규칙은 무조건 지킨다.

## 리소스 라이프사이클

- **Producer / Consumer / Transport는 Room/Peer 클래스 외부에서 직접 `close()` 금지**
  - 항상 `peer.close()` 또는 `room.removePeer(peerId)` 통해서만 정리
  - 이유: close 순서 잘못되면 Worker 죽음, 디버깅 거의 불가능

- **Peer disconnect / room leave 시 정리 순서 (이 순서를 지켜야 함)**
  1. 모든 Producer close
  2. 모든 Consumer close
  3. SendTransport close
  4. RecvTransport close
  5. Peer를 Room에서 제거
  6. Room이 비면 Router close + rooms Map에서 제거

- **Worker가 죽었을 때(`worker.on('died')`)는 자동 재생성**
  - 죽은 Worker가 들고 있던 Room들은 모두 손실됨 — 클라이언트에 재참여 신호 보내기

## Consumer 생성 (자주 실수하는 부분)

- **반드시 `router.canConsume()` 체크 후 consume**
  ```typescript
  if (!router.canConsume({ producerId, rtpCapabilities })) return null
  ```

- **Consumer는 항상 `paused: true`로 생성**
  - 생성 직후 클라이언트에게 옵션 전달
  - 클라이언트가 `consumer.resume()` 요청 보내면 그때 resume
  - 이유: 첫 RTP 패킷이 클라이언트 transport ready 전에 오면 영구 손실

- **Producer 본인은 자기 Producer를 consume 금지** — peer.id 비교로 필터링

## Transport

- **`transport.connect({ dtlsParameters })`는 produce/consume 호출 전에 반드시 실행**
- **`dtlsstatechange === 'closed'` 이벤트에서 transport.close() 호출**
- **로컬 개발: `announcedIp = 127.0.0.1`, 프로덕션: 공인 IP** (`.env`로 분기)

## Signaling Handler 에러 처리

- **handler 내부에서 절대 `throw` 금지** — Socket.io ack callback에 error 문자열 전달
  ```typescript
  socket.on('producer:create', async (data, cb) => {
    try {
      // ... logic
      cb(null, { producerId: producer.id })
    } catch (err: any) {
      cb(err.message)  // ← throw 대신 이렇게
    }
  })
  ```
- 이유: handler에서 throw하면 클라이언트가 영원히 ack 대기

## EventEmitter 정리

- Room/Peer/Transport에 등록한 listener는 close 시점에 명시적으로 제거
- `removeAllListeners()` 또는 named function 참조 보관 후 `off()`
- 누락 시 메모리 누수 + Worker 재생성 시 좀비 listener 폭주

## Simulcast 인코딩

3개 레이어로 고정 (변경 금지):
```typescript
encodings: [
  { rid: 'r0', maxBitrate: 100_000, scalabilityMode: 'S1T3' },  // 180p
  { rid: 'r1', maxBitrate: 300_000, scalabilityMode: 'S1T3' },  // 360p
  { rid: 'r2', maxBitrate: 900_000, scalabilityMode: 'S1T3' },  // 720p
]
```

## RTC 포트 범위

- Worker마다 RTC 포트 분리 금지 — 하나의 풀 (10000–10100) 공유
- 프로덕션 방화벽: UDP/TCP 10000–10100 오픈 필수
