# Glossary — 용어집

다음 세션이 헷갈리지 않도록 핵심 용어를 정의.

---

## SFU 관련 (mediasoup)

| 용어 | 정의 |
|------|------|
| **SFU** | Selective Forwarding Unit. 각 참여자의 미디어 스트림을 받아 다른 참여자들에게 선택적으로 전달하는 서버. P2P보다 확장성이 높고 MCU보다 비용이 낮음. |
| **Worker** | mediasoup의 별도 프로세스. CPU 코어 1개를 점유. Router를 호스팅함. |
| **Router** | Room의 미디어 라우팅 단위. Codec 협상과 RTP 라우팅을 담당. 1 Room = 1 Router. |
| **Transport** | 단일 peer와의 ICE/DTLS/SRTP 연결 채널. SendTransport(produce용)와 RecvTransport(consume용)로 분리. |
| **Producer** | peer가 서버에 발행하는 미디어 스트림 (예: 자기 카메라 영상). |
| **Consumer** | peer가 다른 peer의 Producer를 구독해 받는 스트림. Producer 1개당 N개 Consumer 가능. |
| **Simulcast** | 동일 비디오를 여러 비트레이트로 동시 송출. 수신측 네트워크 상태에 따라 레이어 선택. |
| **RTP Capabilities** | 클라이언트와 라우터가 지원하는 코덱/RTP 헤더 확장 정의. 협상 기준. |
| **DTLS Parameters** | Transport 연결 시 미디어 암호화에 사용되는 인증서 fingerprint. |

---

## 도메인 (이 프로젝트 한정)

| 용어 | 정의 |
|------|------|
| **Room** | 화상회의가 열리는 공간. 1개 Router를 가지고 N명의 Peer를 관리. |
| **Peer** | Room 내 개별 참여자. 1 Peer = 1 Socket = 1 SendTransport + 1 RecvTransport + N Producers + M Consumers. |
| **Sign Lang Mode (수화 모드)** | 사용자가 토글하는 상태. ON일 때만 MediaPipe 추론 + OpenAI 세션 가동. |
| **Landmark** | MediaPipe가 추출한 인체 부위 좌표 (손 21점 × 2, 신체 33점, 얼굴 468점). 정규화 좌표(0~1) 사용. |
| **Translation Broadcast** | OpenAI가 생성한 수화 → 자연어 번역 결과를 Room 내 다른 peer들에게 socket.io로 전송. |
| **Layout (녹화)** | 녹화 시 비디오 합성 방식 — Grid / Speaker / Spotlight. |

---

## 인프라

| 용어 | 정의 |
|------|------|
| **Worker Pool** | 서버 시작 시 CPU 코어 수만큼 미리 생성한 Worker들. 새 Room 생성 시 가장 부하 적은 Worker에 할당. |
| **Signaling** | WebRTC 메타데이터(SDP, ICE candidate, transport options) 교환. 이 프로젝트는 Socket.io 사용. |
| **TURN Server** | 방화벽/NAT 환경에서 미디어 릴레이. 프로덕션 필수, 로컬 개발 단계는 불필요. |
| **announcedIp** | 클라이언트에게 알릴 서버 공인 IP. 로컬: `127.0.0.1`, 프로덕션: 실제 공인 IP. |

---

## 프론트엔드

| 용어 | 정의 |
|------|------|
| **mediasoup-client** | 브라우저에서 mediasoup 서버와 통신하는 SDK. 서버용 `mediasoup`와 별개 패키지. |
| **Device** | mediasoup-client의 핵심 객체. RTP capabilities를 load하고 Transport를 생성. |
| **Track** | `MediaStreamTrack`. 비디오 또는 오디오 단일 스트림. Producer는 1 Track만 발행. |
| **CRDT** | Conflict-free Replicated Data Type. 화이트보드/문서 협업에서 충돌 없이 동시 편집 가능하게 함. Y.js 사용. |

---

## OpenAI / AI

| 용어 | 정의 |
|------|------|
| **Realtime API** | OpenAI의 WebSocket 기반 스트리밍 API. 텍스트/오디오/툴 사용을 실시간으로 처리. |
| **Modality** | 입력/출력 형식 — `text`, `audio` 등. 이 프로젝트는 `text` 출력만 사용 (비용 ↓). |
| **Session** | Realtime API의 단일 연결. peer당 1개 유지 권장. |
| **delta event** | 스트리밍 중 부분 출력 이벤트. 자막 점진적 표시에 사용. |

---

## 약어

| 약어 | 풀어쓰기 |
|------|----------|
| KSL | Korean Sign Language (한국 수어) |
| WS | WebSocket |
| RTC | Real-Time Communication |
| ICE | Interactive Connectivity Establishment |
| DTLS | Datagram Transport Layer Security |
| SRTP | Secure Real-time Transport Protocol |
| SDP | Session Description Protocol |
| VP8 / VP9 / H.264 | 비디오 코덱 |
| Opus | 오디오 코덱 (mediasoup 기본값) |
| PPR | Partial Prerendering (Next.js) |
