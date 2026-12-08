import { randomUUID } from 'node:crypto';
import { pool } from '../../../db.js';

export interface ChatMessage {
  id: number;
  roomId: string;
  username: string;
  content: string;
  createdAt: string;
}

export type JoinSeatResult =
  | { ok: true; participantId: string; seatToken: string }
  | { ok: false; reason: 'ROOM_FULL' | 'ROOM_NOT_FOUND' };

const SEAT_TTL_SECONDS = 45;

export async function acquireSeat(
  roomId: string,
  socketId: string
): Promise<JoinSeatResult> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const roomRes = await client.query<{ max_capacity: number }>(
      'SELECT max_capacity FROM chat_rooms WHERE room_id = $1 FOR UPDATE',
      [roomId]
    );
    if (roomRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return { ok: false, reason: 'ROOM_NOT_FOUND' };
    }
    const maxCapacity = roomRes.rows[0].max_capacity;

    // 期限切れ席の回収
    await client.query(
      'DELETE FROM chat_participants WHERE room_id = $1 AND expires_at <= NOW()',
      [roomId]
    );

    const countRes = await client.query<{ count: number }>(
      'SELECT COUNT(*)::int AS count FROM chat_participants WHERE room_id = $1',
      [roomId]
    );
    if (countRes.rows[0].count >= maxCapacity) {
      await client.query('ROLLBACK');
      return { ok: false, reason: 'ROOM_FULL' };
    }

    const participantId = randomUUID();
    const seatToken = randomUUID();

    await client.query(
      `INSERT INTO chat_participants (participant_id, room_id, seat_token, socket_id, expires_at, updated_at)
       VALUES ($1, $2, $3, $4, NOW() + ($5 || ' seconds')::interval, NOW())`,
      [participantId, roomId, seatToken, socketId, String(SEAT_TTL_SECONDS)]
    );

    await client.query('COMMIT');
    return { ok: true, participantId, seatToken };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function releaseSeat(participantId: string): Promise<void> {
  await pool.query('DELETE FROM chat_participants WHERE participant_id = $1', [
    participantId,
  ]);
}

export async function verifyAndExtendSeat(
  roomId: string,
  participantId: string,
  seatToken: string,
  extend: boolean
): Promise<boolean> {
  if (extend) {
    const res = await pool.query(
      `UPDATE chat_participants
       SET expires_at = NOW() + ($4 || ' seconds')::interval,
           updated_at = NOW()
       WHERE room_id = $1
         AND participant_id = $2
         AND seat_token = $3
         AND expires_at > NOW()`,
      [roomId, participantId, seatToken, String(SEAT_TTL_SECONDS)]
    );
    return (res.rowCount ?? 0) > 0;
  }

  const res = await pool.query(
    `SELECT 1 FROM chat_participants
     WHERE room_id = $1
       AND participant_id = $2
       AND seat_token = $3
       AND expires_at > NOW()`,
    [roomId, participantId, seatToken]
  );
  return (res.rowCount ?? 0) > 0;
}

export async function insertMessage(
  roomId: string,
  username: string,
  content: string
): Promise<ChatMessage> {
  const res = await pool.query<{
    id: string;
    room_id: string;
    username: string;
    content: string;
    created_at: Date;
  }>(
    `INSERT INTO chat_messages (room_id, username, content)
     VALUES ($1, $2, $3)
     RETURNING id, room_id, username, content, created_at`,
    [roomId, username, content]
  );
  const row = res.rows[0];
  return {
    id: Number(row.id),
    roomId: row.room_id,
    username: row.username,
    content: row.content,
    createdAt: row.created_at.toISOString(),
  };
}

export async function getRecentMessages(
  roomId: string,
  limit = 20
): Promise<ChatMessage[]> {
  const res = await pool.query<{
    id: string;
    room_id: string;
    username: string;
    content: string;
    created_at: Date;
  }>(
    `SELECT id, room_id, username, content, created_at
     FROM (
       SELECT id, room_id, username, content, created_at
       FROM chat_messages
       WHERE room_id = $1
       ORDER BY id DESC
       LIMIT $2
     ) recent
     ORDER BY id ASC`,
    [roomId, limit]
  );
  return res.rows.map((row) => ({
    id: Number(row.id),
    roomId: row.room_id,
    username: row.username,
    content: row.content,
    createdAt: row.created_at.toISOString(),
  }));
}

export async function getMessagesAfter(
  roomId: string,
  afterId: number,
  limit = 20
): Promise<ChatMessage[]> {
  const res = await pool.query<{
    id: string;
    room_id: string;
    username: string;
    content: string;
    created_at: Date;
  }>(
    `SELECT id, room_id, username, content, created_at
     FROM chat_messages
     WHERE room_id = $1 AND id > $2
     ORDER BY id ASC
     LIMIT $3`,
    [roomId, afterId, limit]
  );
  return res.rows.map((row) => ({
    id: Number(row.id),
    roomId: row.room_id,
    username: row.username,
    content: row.content,
    createdAt: row.created_at.toISOString(),
  }));
}