// 수화 번역 도메인 타입 (Phase 2 본격 구현 / Phase 1에서는 자리만 잡음)

export type SignLangMode = 'off' | 'on'

export interface SignLangSessionState {
  peerId: string
  mode: SignLangMode
  startedAt?: number
  lastLandmarkAt?: number
}

// MediaPipe Holistic landmark 정의 (정규화 좌표 0~1)
export interface Landmark2D {
  x: number
  y: number
  visibility?: number
}

export interface Landmark3D extends Landmark2D {
  z: number
}

export const HAND_LANDMARK_COUNT = 21
export const POSE_LANDMARK_COUNT = 33
export const FACE_LANDMARK_COUNT = 468
