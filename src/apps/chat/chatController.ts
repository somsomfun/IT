import type { NextFunction, Request, Response } from 'express';
import { getMessagesAfter, verifyAndExtendSeat } from './chatModel.js';
import { isValidUuid } from './chatService.js';

const ALLOWED_ROOM_ID = 'general';

export function renderChatPage(_req: Request, res: Response): void {
  res.render('chat/index', {
    roomId: ALLOWED_ROOM_ID,
    maxCapacity: 5,
    maxUsernameLength: 20,
    maxContentLength: 200,
  });
}

export async function getDeltaMessages(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const roomId = String(req.query.roomId ?? '');
    const participantId = req.query.participantId;
    const seatToken = req.query.seatToken;
    const afterIdRaw = Number(req.query.afterId ?? 0);

    if (
      roomId !== ALLOWED_ROOM_ID ||
      !isValidUuid(participantId) ||
      !isValidUuid(seatToken) ||
      !Number.isInteger(afterIdRaw) ||
      afterIdRaw < 0
    ) {
      res.status(400).json({
        ok: false,
        error: 'パラメータが不正です。',
      });
      return;
    }

    const authorized = await verifyAndExtendSeat(
      roomId,
      participantId,
      seatToken,
      false
    );
    if (!authorized) {
      res.status(403).json({
        ok: false,
        error: '入室資格が確認できません。',
      });
      return;
    }

    const messages = await getMessagesAfter(roomId, afterIdRaw, 20);
    res.json({ ok: true, messages });
  } catch (error) {
    console.error('[chat] getDeltaMessages error:', error);
    res.status(503).json({
      ok: false,
      error: '履歴の同期中にデータベースエラーが発生しました。',
    });
  }
}