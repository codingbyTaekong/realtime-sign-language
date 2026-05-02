// W3C RTCIceServer 호환 형식. mediasoup-client.Device.createSendTransport({ iceServers })에 그대로 전달 가능.

export interface IceServerConfig {
  urls: string | string[]
  username?: string
  credential?: string
}

export interface IceServersResponse {
  iceServers: IceServerConfig[]
  // 클라이언트가 만료 전에 갱신 fetch 하기 위한 TTL (초)
  // 0이면 자격증명 없이 STUN만 — 갱신 불필요
  ttlSeconds: number
}
