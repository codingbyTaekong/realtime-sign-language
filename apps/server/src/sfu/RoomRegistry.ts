import { logger } from '../config/logger.js'
import { Room } from './Room.js'

// 룸 인스턴스 레지스트리 (프로세스 메모리).
// 멀티 프로세스 / 분산 SFU 도입 시 Redis 기반으로 교체 예정 (Phase 5).
class RoomRegistry {
  private readonly rooms = new Map<string, Room>()

  async getOrCreate(roomId: string): Promise<Room> {
    let room = this.rooms.get(roomId)
    if (room) return room

    room = await Room.create(roomId, roomId)
    this.rooms.set(roomId, room)

    room.once('empty', () => {
      logger.info({ roomId }, 'room empty — closing')
      room?.close()
      this.rooms.delete(roomId)
    })

    logger.info({ roomId }, 'room created')
    return room
  }

  get(roomId: string): Room | undefined {
    return this.rooms.get(roomId)
  }

  get size(): number {
    return this.rooms.size
  }

  closeAll(): void {
    for (const room of this.rooms.values()) room.close()
    this.rooms.clear()
  }
}

export const roomRegistry = new RoomRegistry()
