import crypto from 'crypto';
import { promisify } from 'util';
import { pool } from '../../../../db.js';
import { roomModel, type ChatV2RoomSummary } from '../models/roomModel.js';

const scryptAsync = promisify(crypto.scrypt);
export const MAX_ACTIVE_ROOMS = 5;
export const MAX_SEATS_PER_ROOM = 5;

export class RoomServiceError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: 'INVALID_INPUT' | 'ROOM_LIMIT_REACHED',
    message: string
  ) {
    super(message);
  }
}

async function hashPassword(plain: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = (await scryptAsync(plain, salt, 64)) as Buffer;
  return `${salt}:${derived.toString('hex')}`;
}

function validateRoomInput(input: {
  name?: unknown;
  password?: unknown;
  durationMinutes?: unknown;
}): { name: string; password: string; durationMinutes: number } {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (name.length < 1 || name.length > 40) {
    throw new RoomServiceError(
      400,
      'INVALID_INPUT',
      'ルーム名は1文字以上40文字以内で入力してください。'
    );
  }

  const password = typeof input.password === 'string' ? input.password : '';
  if (password.length < 4 || password.length > 64) {
    throw new RoomServiceError(
      400,
      'INVALID_INPUT',
      'パスワードは4文字以上64文字以内で入力してください。'
    );
  }

  const durationNum =
    typeof input.durationMinutes === 'number'
      ? input.durationMinutes
      : Number(input.durationMinutes);
  if (!Number.isInteger(durationNum) || durationNum < 1 || durationNum > 60) {
    throw new RoomServiceError(
      400,
      'INVALID_INPUT',
      '維持時間は1分以上60分以下の整数で指定してください。'
    );
  }

  return { name, password, durationMinutes: durationNum };
}

export const roomService = {
  async listRooms(): Promise<ChatV2RoomSummary[]> {
    const client = await pool.connect();
    try {
      await roomModel.expireRooms(client);
      return await roomModel.listActiveRooms(client, MAX_SEATS_PER_ROOM);
    } finally {
      client.release();
    }
  },

  async createRoom(input: {
    name?: unknown;
    password?: unknown;
    durationMinutes?: unknown;
  }): Promise<{
    id: string;
    name: string;
    durationMinutes: number;
    expiresAt: string;
    createdAt: string;
    activeSeats: number;
    maxSeats: number;
  }> {
    const validated = validateRoomInput(input);
    const passwordHash = await hashPassword(validated.password);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await roomModel.acquireRoomCreationLock(client);
      await roomModel.expireRooms(client);

      const activeCount = await roomModel.countActiveRooms(client);
      if (activeCount >= MAX_ACTIVE_ROOMS) {
        await client.query('ROLLBACK');
        throw new RoomServiceError(
          409,
          'ROOM_LIMIT_REACHED',
          `同時に作成できるルームは最大${MAX_ACTIVE_ROOMS}件です。`
        );
      }

      const created = await roomModel.insertRoom(client, {
        name: validated.name,
        passwordHash,
        durationMinutes: validated.durationMinutes,
      });

      await client.query('COMMIT');
      return {
        id: created.id,
        name: created.name,
        durationMinutes: created.duration_minutes,
        expiresAt: created.expires_at,
        createdAt: created.created_at,
        activeSeats: 0,
        maxSeats: MAX_SEATS_PER_ROOM,
      };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  },
};