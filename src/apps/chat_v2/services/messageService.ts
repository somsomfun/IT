import { pool } from '../../../../db.js';
import { messageModel, type ChatV2MessageRecord } from '../models/messageModel.js';
import { seatService } from './seatService.js';

export const HISTORY_LIMIT = 20;

export class MessageServiceError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: 'FORBIDDEN' | 'INVALID_INPUT',
    message: string
  ) {
    super(message);
  }
}

function normalizeSenderName(raw?: unknown): string {
  if (typeof raw !== 'string') return 'ゲスト';
  const trimmed = raw.trim();
  if (!trimmed) return 'ゲスト';
  return trimmed.slice(0, 24);
}

function normalizeBody(raw?: unknown): string {
  if (typeof raw !== 'string') {
    throw new MessageServiceError(400, 'INVALID_INPUT', 'メッセージを入力してください。');
  }
  const trimmed = raw.trim();
  if (trimmed.length < 1 || trimmed.length > 500) {
    throw new MessageServiceError(
      400,
      'INVALID_INPUT',
      'メッセージは1文字以上500文字以内で入力してください。'
    );
  }
  return trimmed;
}

export const messageService = {
  async getHistory(params: {
    roomId: string;
    sessionToken?: string;
  }): Promise<ChatV2MessageRecord[]> {
    const seat = await seatService.authorizeSeat({
      roomId: params.roomId,
      sessionToken: params.sessionToken,
    });
    if (!seat) {
      throw new MessageServiceError(403, 'FORBIDDEN', 'このルームの履歴を閲覧する権限がありません。');
    }
    return messageModel.listRecentMessages(pool, params.roomId, HISTORY_LIMIT);
  },

  async createMessage(params: {
    roomId: string;
    sessionToken?: string;
    senderName?: unknown;
    body?: unknown;
  }): Promise<ChatV2MessageRecord> {
    const seat = await seatService.authorizeSeat({
      roomId: params.roomId,
      sessionToken: params.sessionToken,
    });
    if (!seat) {
      throw new MessageServiceError(403, 'FORBIDDEN', '入室中の席が確認できないため投稿できません。');
    }

    const senderName = normalizeSenderName(params.senderName);
    const body = normalizeBody(params.body);

    return messageModel.insertMessage(pool, {
      roomId: params.roomId,
      seatId: seat.seat_id,
      senderName,
      body,
    });
  },
};