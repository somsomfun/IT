import crypto from 'crypto';
import { promisify } from 'util';
import { pool } from '../../../../db.js';
import { seatModel } from '../models/seatModel.js';
import { MAX_SEATS_PER_ROOM } from './roomService.js';

const scryptAsync = promisify(crypto.scrypt);
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 60 * 1000;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface AttemptState {
  failures: number;
  lockedUntil: number;
}

// 単一プロセス向け暫定ストア。複数インスタンスで厳密共有する場合は Redis/DB に置換
const attemptMap = new Map<string, AttemptState>();

export class SeatServiceError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code:
      | 'INVALID_INPUT'
      | 'UNAUTHORIZED'
      | 'LOCKED'
      | 'ROOM_CLOSED'
      | 'ROOM_FULL'
      | 'NOT_FOUND'
      | 'ALREADY_LEFT',
    message: string
  ) {
    super(message);
  }
}

function assertUuid(roomId: string): void {
  if (!UUID_REGEX.test(roomId)) {
    throw new SeatServiceError(400, 'INVALID_INPUT', 'ルームIDの形式が不正です。');
  }
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function generateToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

async function verifyPassword(plain: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const expected = Buffer.from(keyHex, 'hex');
  const derived = (await scryptAsync(plain, salt, 64)) as Buffer;
  if (expected.length !== derived.length) return false;
  return crypto.timingSafeEqual(expected, derived);
}

function buildAttemptKey(roomId: string, clientKey: string): string {
  return `${roomId}:${clientKey}`;
}

function checkLock(key: string, now: number): void {
  const state = attemptMap.get(key);
  if (!state) return;
  if (state.lockedUntil > now) {
    const sec = Math.ceil((state.lockedUntil - now) / 1000);
    throw new SeatServiceError(
      429,
      'LOCKED',
      `パスワードの試行回数が上限に達しました。約${sec}秒後に再試行してください。`
    );
  }
  if (state.lockedUntil !== 0 && state.lockedUntil <= now) {
    attemptMap.delete(key);
  }
}

function recordFailure(key: string, now: number): void {
  const current = attemptMap.get(key) ?? { failures: 0, lockedUntil: 0 };
  const failures = current.failures + 1;
  if (failures >= MAX_FAILED_ATTEMPTS) {
    attemptMap.set(key, { failures: 0, lockedUntil: now + LOCK_DURATION_MS });
  } else {
    attemptMap.set(key, { failures, lockedUntil: 0 });
  }
}

function clearFailures(key: string): void {
  attemptMap.delete(key);
}

export const seatService = {
  /** 入室または同一タブの再入室（行ロックで5席上限・二重カウント防止） */
  async joinOrRejoinRoom(params: {
    roomId: string;
    password?: unknown;
    resumeToken?: unknown;
    clientKey: string;
  }): Promise<{
    roomId: string;
    roomName: string;
    seatId: string;
    sessionToken: string;
    expiresAt: string;
    rejoined: boolean;
  }> {
    assertUuid(params.roomId);

    const attemptKey = buildAttemptKey(params.roomId, params.clientKey);
    const now = Date.now();
    checkLock(attemptKey, now);

    const rawResumeToken =
      typeof params.resumeToken === 'string' && params.resumeToken.trim().length > 0
        ? params.resumeToken.trim()
        : null;
    const resumeTokenHash = rawResumeToken ? hashToken(rawResumeToken) : null;

    const rawPassword = typeof params.password === 'string' ? params.password : '';
    const hasPassword = rawPassword.trim().length > 0;

    if (!resumeTokenHash && !hasPassword) {
      recordFailure(attemptKey, now);
      throw new SeatServiceError(401, 'UNAUTHORIZED', 'パスワードを入力してください。');
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const room = await seatModel.lockRoomForUpdate(client, params.roomId);
      if (!room) {
        await client.query('ROLLBACK');
        throw new SeatServiceError(404, 'NOT_FOUND', '対象のルームが見つかりません。');
      }

      const isExpired = new Date(room.expires_at).getTime() <= Date.now();
      if (room.closed_at !== null || isExpired) {
        await seatModel.closeRoomAndReleaseSeats(client, room.id);
        await client.query('COMMIT');
        throw new SeatServiceError(410, 'ROOM_CLOSED', 'このルームは終了しました。');
      }

      if (resumeTokenHash) {
        const existingSeat = await seatModel.findActiveSeatByTokenHash(
          client,
          room.id,
          resumeTokenHash
        );
        if (existingSeat) {
          clearFailures(attemptKey);
          await client.query('COMMIT');
          return {
            roomId: room.id,
            roomName: room.name,
            seatId: existingSeat.id,
            sessionToken: rawResumeToken!,
            expiresAt: room.expires_at,
            rejoined: true,
          };
        }
      }

      if (!hasPassword) {
        recordFailure(attemptKey, now);
        await client.query('ROLLBACK');
        throw new SeatServiceError(401, 'UNAUTHORIZED', 'パスワードを入力してください。');
      }

      const passwordOk = await verifyPassword(rawPassword, room.password_hash);
      if (!passwordOk) {
        recordFailure(attemptKey, now);
        await client.query('ROLLBACK');
        throw new SeatServiceError(401, 'UNAUTHORIZED', 'パスワードが一致しません。');
      }

      const activeSeats = await seatModel.countActiveSeats(client, room.id);
      if (activeSeats >= MAX_SEATS_PER_ROOM) {
        await client.query('ROLLBACK');
        throw new SeatServiceError(
          409,
          'ROOM_FULL',
          `このルームは満席（${MAX_SEATS_PER_ROOM}/${MAX_SEATS_PER_ROOM}席）です。別のルームを選ぶか、空きが出るまでお待ちください。`
        );
      }

      const newToken = generateToken();
      const seat = await seatModel.insertSeat(client, {
        roomId: room.id,
        tokenHash: hashToken(newToken),
      });

      clearFailures(attemptKey);
      await client.query('COMMIT');

      return {
        roomId: room.id,
        roomName: room.name,
        seatId: seat.id,
        sessionToken: newToken,
        expiresAt: room.expires_at,
        rejoined: false,
      };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  },

  /** 明示退出（席を解放） */
  async leaveRoom(params: { roomId: string; sessionToken?: unknown }): Promise<void> {
    assertUuid(params.roomId);

    if (typeof params.sessionToken !== 'string' || params.sessionToken.trim().length === 0) {
      throw new SeatServiceError(400, 'INVALID_INPUT', '入室情報がありません。');
    }

    const tokenHash = hashToken(params.sessionToken.trim());
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await seatModel.lockRoomForUpdate(client, params.roomId);
      const released = await seatModel.releaseSeatByTokenHash(client, params.roomId, tokenHash);
      await client.query('COMMIT');

      if (!released) {
        throw new SeatServiceError(404, 'ALREADY_LEFT', 'すでに退出済み、または無効な席です。');
      }
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  },

  /** 履歴・投稿・Socket join 用の資格検証 */
  async authorizeSeat(params: { roomId: string; sessionToken?: string }) {
    if (!UUID_REGEX.test(params.roomId)) {
      return null;
    }
    if (!params.sessionToken || params.sessionToken.trim().length === 0) {
      return null;
    }
    const tokenHash = hashToken(params.sessionToken.trim());
    return seatModel.verifyActiveSeat(pool, params.roomId, tokenHash);
  },
};