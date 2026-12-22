import { Router } from 'express';
import { messageService, MessageServiceError } from './services/messageService.js';
import { roomService, RoomServiceError } from './services/roomService.js';
import { seatService, SeatServiceError } from './services/seatService.js';

export const chatV2PageRouter = Router();
export const chatV2ApiRouter = Router();

chatV2PageRouter.get('/', (_req, res) => {
  res.render('chat_v2/index');
});

chatV2ApiRouter.get('/rooms', async (_req, res) => {
  try {
    const rooms = await roomService.listRooms();
    res.json({ rooms });
  } catch (err) {
    console.error('[chat_v2] list rooms error:', err);
    res.status(500).json({ error: 'ルーム一覧の取得に失敗しました。' });
  }
});

chatV2ApiRouter.post('/rooms', async (req, res) => {
  try {
    const { name, password, durationMinutes } = req.body ?? {};
    const room = await roomService.createRoom({ name, password, durationMinutes });
    res.status(201).json({ room });
  } catch (err) {
    if (err instanceof RoomServiceError) {
      res.status(err.statusCode).json({ code: err.code, error: err.message });
      return;
    }
    console.error('[chat_v2] create room error:', err);
    res.status(500).json({ error: 'ルーム作成に失敗しました。' });
  }
});

chatV2ApiRouter.post('/rooms/:roomId/join', async (req, res) => {
  try {
    const { roomId } = req.params;
    const { password, resumeToken } = req.body ?? {};
    const clientKey = req.ip || 'unknown';

    const result = await seatService.joinOrRejoinRoom({
      roomId,
      password,
      resumeToken,
      clientKey,
    });

    res.json({
      roomId: result.roomId,
      roomName: result.roomName,
      seatId: result.seatId,
      sessionToken: result.sessionToken,
      expiresAt: result.expiresAt,
      rejoined: result.rejoined,
    });
  } catch (err) {
    if (err instanceof SeatServiceError) {
      res.status(err.statusCode).json({ code: err.code, error: err.message });
      return;
    }
    console.error('[chat_v2] join room error:', err);
    res.status(500).json({ error: '入室処理に失敗しました。' });
  }
});

chatV2ApiRouter.post('/rooms/:roomId/leave', async (req, res) => {
  try {
    const { roomId } = req.params;
    const { sessionToken } = req.body ?? {};
    await seatService.leaveRoom({ roomId, sessionToken });
    res.json({ left: true });
  } catch (err) {
    if (err instanceof SeatServiceError) {
      res.status(err.statusCode).json({ code: err.code, error: err.message });
      return;
    }
    console.error('[chat_v2] leave room error:', err);
    res.status(500).json({ error: '退出処理に失敗しました。' });
  }
});

chatV2ApiRouter.get('/rooms/:roomId/messages', async (req, res) => {
  try {
    const { roomId } = req.params;
    const headerToken = req.header('x-chat-v2-token');
    const sessionToken = typeof headerToken === 'string' ? headerToken : '';

    const messages = await messageService.getHistory({ roomId, sessionToken });
    res.json({ messages });
  } catch (err) {
    if (err instanceof MessageServiceError) {
      res.status(err.statusCode).json({ code: err.code, error: err.message });
      return;
    }
    console.error('[chat_v2] messages error:', err);
    res.status(500).json({ error: '履歴の取得に失敗しました。' });
  }
});