import type { Pool, PoolClient } from 'pg';

export interface ChatV2RoomSummary {
  id: string;
  name: string;
  duration_minutes: number;
  expires_at: string;
  created_at: string;
  active_seats: number;
  max_seats: number;
}

export interface ChatV2RoomRecord {
  id: string;
  name: string;
  password_hash: string;
  duration_minutes: number;
  expires_at: string;
  closed_at: string | null;
  created_at: string;
}

export const roomModel = {
  /** 期限切れルームを終了扱いし、残存する有効席を一括解放 */
  async expireRooms(db: Pool | PoolClient): Promise<void> {
    await db.query(
      `UPDATE chat_v2_seats s
       SET left_at = COALESCE(s.left_at, NOW())
       FROM chat_v2_rooms r
       WHERE r.id = s.room_id
         AND s.left_at IS NULL
         AND (r.closed_at IS NOT NULL OR r.expires_at <= NOW())`
    );

    await db.query(
      `UPDATE chat_v2_rooms
       SET closed_at = COALESCE(closed_at, NOW())
       WHERE closed_at IS NULL
         AND expires_at <= NOW()`
    );
  },

  /** アクティブなルーム一覧（最大5件想定）を取得 */
  async listActiveRooms(db: Pool | PoolClient, maxSeats: number): Promise<ChatV2RoomSummary[]> {
    const res = await db.query<ChatV2RoomSummary>(
      `SELECT
         r.id,
         r.name,
         r.duration_minutes,
         r.expires_at,
         r.created_at,
         COUNT(s.id)::int AS active_seats,
         $1::int AS max_seats
       FROM chat_v2_rooms r
       LEFT JOIN chat_v2_seats s
         ON s.room_id = r.id
        AND s.left_at IS NULL
       WHERE r.closed_at IS NULL
         AND r.expires_at > NOW()
       GROUP BY r.id
       ORDER BY r.created_at ASC`,
      [maxSeats]
    );
    return res.rows;
  },

  /** ルーム作成前のシリアライズ用ロック（テーブル単位のアドバイザリロック） */
  async acquireRoomCreationLock(client: PoolClient): Promise<void> {
    await client.query(`SELECT pg_advisory_xact_lock(20261222, 1)`);
  },

  /** 有効ルーム数をカウント */
  async countActiveRooms(client: PoolClient): Promise<number> {
    const res = await client.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count
       FROM chat_v2_rooms
       WHERE closed_at IS NULL
         AND expires_at > NOW()`
    );
    return Number(res.rows[0]?.count ?? 0);
  },

  /** 新規ルームを挿入 */
  async insertRoom(
    client: PoolClient,
    params: {
      name: string;
      passwordHash: string;
      durationMinutes: number;
    }
  ): Promise<ChatV2RoomRecord> {
    const res = await client.query<ChatV2RoomRecord>(
      `INSERT INTO chat_v2_rooms (name, password_hash, duration_minutes, expires_at)
       VALUES ($1, $2, $3::int, NOW() + make_interval(mins => $3::int))
       RETURNING id, name, password_hash, duration_minutes, expires_at, closed_at, created_at`,
      [params.name, params.passwordHash, params.durationMinutes]
    );
    return res.rows[0];
  },
};