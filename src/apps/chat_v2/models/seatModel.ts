import type { Pool, PoolClient } from 'pg';

export interface RoomLockRow {
  id: string;
  name: string;
  password_hash: string;
  expires_at: string;
  closed_at: string | null;
}

export interface SeatRow {
  id: string;
  room_id: string;
  joined_at: string;
  left_at: string | null;
}

export interface ActiveSeatContext {
  seat_id: string;
  room_id: string;
  room_name: string;
  expires_at: string;
  closed_at: string | null;
}

export const seatModel = {
  /** 入室・再入室・退出の対象ルームを行ロック（FOR UPDATE）で取得 */
  async lockRoomForUpdate(client: PoolClient, roomId: string): Promise<RoomLockRow | null> {
    const res = await client.query<RoomLockRow>(
      `SELECT id, name, password_hash, expires_at, closed_at
       FROM chat_v2_rooms
       WHERE id = $1::uuid
       FOR UPDATE`,
      [roomId]
    );
    return res.rows[0] ?? null;
  },

  /** 期限切れルームを終了扱いにし、残存する有効席を一括解放 */
  async closeRoomAndReleaseSeats(client: PoolClient, roomId: string): Promise<void> {
    await client.query(
      `UPDATE chat_v2_rooms
       SET closed_at = COALESCE(closed_at, NOW())
       WHERE id = $1::uuid`,
      [roomId]
    );

    await client.query(
      `UPDATE chat_v2_seats
       SET left_at = NOW()
       WHERE room_id = $1::uuid AND left_at IS NULL`,
      [roomId]
    );
  },

  /** 同一ルームでトークンハッシュに一致する有効席を検索（再接続・二重カウント防止用） */
  async findActiveSeatByTokenHash(
    db: Pool | PoolClient,
    roomId: string,
    tokenHash: string
  ): Promise<SeatRow | null> {
    const res = await db.query<SeatRow>(
      `SELECT id, room_id, joined_at, left_at
       FROM chat_v2_seats
       WHERE room_id = $1::uuid
         AND session_token_hash = $2
         AND left_at IS NULL
       LIMIT 1`,
      [roomId, tokenHash]
    );
    return res.rows[0] ?? null;
  },

  /** 対象ルームの有効席数（left_at IS NULL）をカウント */
  async countActiveSeats(db: Pool | PoolClient, roomId: string): Promise<number> {
    const res = await db.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count
       FROM chat_v2_seats
       WHERE room_id = $1::uuid AND left_at IS NULL`,
      [roomId]
    );
    return Number(res.rows[0]?.count ?? 0);
  },

  /** 新規席を挿入 */
  async insertSeat(
    client: PoolClient,
    params: { roomId: string; tokenHash: string }
  ): Promise<SeatRow> {
    const res = await client.query<SeatRow>(
      `INSERT INTO chat_v2_seats (room_id, session_token_hash)
       VALUES ($1::uuid, $2)
       RETURNING id, room_id, joined_at, left_at`,
      [params.roomId, params.tokenHash]
    );
    return res.rows[0];
  },

  /** 明示退出（left_at 更新） */
  async releaseSeatByTokenHash(
    client: PoolClient,
    roomId: string,
    tokenHash: string
  ): Promise<boolean> {
    const res = await client.query<{ id: string }>(
      `UPDATE chat_v2_seats
       SET left_at = NOW()
       WHERE room_id = $1::uuid
         AND session_token_hash = $2
         AND left_at IS NULL
       RETURNING id`,
      [roomId, tokenHash]
    );
    return (res.rowCount ?? 0) > 0;
  },

  /** 履歴・投稿・Socket join 用の入室資格検証 */
  async verifyActiveSeat(
    db: Pool | PoolClient,
    roomId: string,
    tokenHash: string
  ): Promise<ActiveSeatContext | null> {
    const res = await db.query<ActiveSeatContext>(
      `SELECT
         s.id AS seat_id,
         r.id AS room_id,
         r.name AS room_name,
         r.expires_at,
         r.closed_at
       FROM chat_v2_seats s
       INNER JOIN chat_v2_rooms r ON r.id = s.room_id
       WHERE s.room_id = $1::uuid
         AND s.session_token_hash = $2
         AND s.left_at IS NULL
         AND r.closed_at IS NULL
         AND r.expires_at > NOW()
       LIMIT 1`,
      [roomId, tokenHash]
    );
    return res.rows[0] ?? null;
  },
};