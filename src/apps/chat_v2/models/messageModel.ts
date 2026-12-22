import type { Pool, PoolClient } from 'pg';

export interface ChatV2MessageRecord {
  id: string;
  room_id: string;
  seat_id: string | null;
  sender_name: string;
  body: string;
  created_at: string;
}

export const messageModel = {
  /** 指定ルームの最新N件を時系列昇順で取得 */
  async listRecentMessages(
    db: Pool | PoolClient,
    roomId: string,
    limit: number
  ): Promise<ChatV2MessageRecord[]> {
    const res = await db.query<ChatV2MessageRecord>(
      `SELECT id, room_id, seat_id, sender_name, body, created_at
       FROM (
         SELECT id, room_id, seat_id, sender_name, body, created_at
         FROM chat_v2_messages
         WHERE room_id = $1::uuid
         ORDER BY created_at DESC
         LIMIT $2
       ) sub
       ORDER BY created_at ASC`,
      [roomId, limit]
    );
    return res.rows;
  },

  /** メッセージをDB保存 */
  async insertMessage(
    db: Pool | PoolClient,
    params: {
      roomId: string;
      seatId: string;
      senderName: string;
      body: string;
    }
  ): Promise<ChatV2MessageRecord> {
    const res = await db.query<ChatV2MessageRecord>(
      `INSERT INTO chat_v2_messages (room_id, seat_id, sender_name, body)
       VALUES ($1::uuid, $2::uuid, $3, $4)
       RETURNING id, room_id, seat_id, sender_name, body, created_at`,
      [params.roomId, params.seatId, params.senderName, params.body]
    );
    return res.rows[0];
  },
};