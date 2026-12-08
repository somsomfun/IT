import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import {
  acquireSeat,
  getRecentMessages,
  insertMessage,
  releaseSeat,
  verifyAndExtendSeat,
} from './chatModel.js';

const ALLOWED_ROOM_ID = 'general';
const MAX_USERNAME_LENGTH = 20;
const MAX_CONTENT_LENGTH = 200;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

export function initChatSocket(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    transports: ['websocket'],
  });

  io.on('connection', (socket: Socket) => {
    console.log('[chat] connected:', socket.id);
    let currentParticipantId: string | null = null;
    let currentRoomId: string | null = null;

    socket.on('chat:join', async (payload: unknown, ack?: (res: unknown) => void) => {
      try {
        const data = (payload && typeof payload === 'object' ? payload : {}) as {
          roomId?: unknown;
        };
        const roomId =
          typeof data.roomId === 'string' && data.roomId === ALLOWED_ROOM_ID
            ? data.roomId
            : ALLOWED_ROOM_ID;

        // 既に別席を保持していれば一旦解放
        if (currentParticipantId) {
          await releaseSeat(currentParticipantId).catch(() => {});
          currentParticipantId = null;
        }

        const seatResult = await acquireSeat(roomId, socket.id);
        if (!seatResult.ok) {
          if (typeof ack === 'function') {
            ack({
              ok: false,
              reason: seatResult.reason,
              message:
                seatResult.reason === 'ROOM_FULL'
                  ? '現在満席（最大5名）のため入室できません。空きが出るまでお待ちください。'
                  : '指定されたルームが見つかりません。',
            });
          }
          return;
        }

        currentParticipantId = seatResult.participantId;
        currentRoomId = roomId;
        await socket.join(roomId);

        const messages = await getRecentMessages(roomId, 20);

        if (typeof ack === 'function') {
          ack({
            ok: true,
            roomId,
            participantId: seatResult.participantId,
            seatToken: seatResult.seatToken,
            messages,
          });
        }
      } catch (error) {
        console.error('[chat] chat:join error:', error);
        if (currentParticipantId) {
          await releaseSeat(currentParticipantId).catch(() => {});
          currentParticipantId = null;
        }
        if (typeof ack === 'function') {
          ack({
            ok: false,
            reason: 'DB_ERROR',
            message: 'サーバーまたはDBエラーにより入室できませんでした。',
          });
        }
      }
    });

    socket.on('chat:send', async (payload: unknown, ack?: (res: unknown) => void) => {
      try {
        if (!payload || typeof payload !== 'object') {
          if (typeof ack === 'function') {
            ack({ ok: false, reason: 'VALIDATION_ERROR', message: '送信形式が不正です。' });
          }
          return;
        }

        const { roomId, participantId, seatToken, username, content } = payload as {
          roomId?: unknown;
          participantId?: unknown;
          seatToken?: unknown;
          username?: unknown;
          content?: unknown;
        };

        if (
          roomId !== ALLOWED_ROOM_ID ||
          !isValidUuid(participantId) ||
          !isValidUuid(seatToken)
        ) {
          if (typeof ack === 'function') {
            ack({
              ok: false,
              reason: 'UNAUTHORIZED',
              message: '入室資格が確認できません。再接続してください。',
            });
          }
          return;
        }

        if (typeof username !== 'string' || typeof content !== 'string') {
          if (typeof ack === 'function') {
            ack({
              ok: false,
              reason: 'VALIDATION_ERROR',
              message: 'ユーザー名とコメントは文字列で入力してください。',
            });
          }
          return;
        }

        const trimmedUsername = username.trim();
        const trimmedContent = content.trim();

        if (trimmedUsername.length === 0 || trimmedUsername.length > MAX_USERNAME_LENGTH) {
          if (typeof ack === 'function') {
            ack({
              ok: false,
              reason: 'VALIDATION_ERROR',
              message: `ユーザー名は1〜${MAX_USERNAME_LENGTH}文字で入力してください。`,
            });
          }
          return;
        }

        if (trimmedContent.length === 0 || trimmedContent.length > MAX_CONTENT_LENGTH) {
          if (typeof ack === 'function') {
            ack({
              ok: false,
              reason: 'VALIDATION_ERROR',
              message: `コメントは1〜${MAX_CONTENT_LENGTH}文字で入力してください。`,
            });
          }
          return;
        }

        // 共有DBで参加資格を検証しつつ有効期限を延長
        const authorized = await verifyAndExtendSeat(
          roomId,
          participantId,
          seatToken,
          true
        );
        if (!authorized) {
          if (typeof ack === 'function') {
            ack({
              ok: false,
              reason: 'UNAUTHORIZED',
              message: '入室状態が切れています。再入室を行ってください。',
            });
          }
          return;
        }

        // DB保存成功後にのみ同一ルームへ配信
        const savedMessage = await insertMessage(roomId, trimmedUsername, trimmedContent);
        io.to(roomId).emit('chat:message', savedMessage);

        if (typeof ack === 'function') {
          ack({ ok: true, message: savedMessage });
        }
      } catch (error) {
        console.error('[chat] chat:send error:', error);
        if (typeof ack === 'function') {
          ack({
            ok: false,
            reason: 'DB_ERROR',
            message: 'メッセージの保存に失敗しました。時間をおいて再度お試しください。',
          });
        }
      }
    });

    socket.on(
      'chat:heartbeat',
      async (payload: unknown, ack?: (res: unknown) => void) => {
        try {
          const data = (payload && typeof payload === 'object' ? payload : {}) as {
            roomId?: unknown;
            participantId?: unknown;
            seatToken?: unknown;
          };
          if (
            data.roomId !== ALLOWED_ROOM_ID ||
            !isValidUuid(data.participantId) ||
            !isValidUuid(data.seatToken)
          ) {
            if (typeof ack === 'function') ack({ ok: false });
            return;
          }
          const alive = await verifyAndExtendSeat(
            data.roomId,
            data.participantId,
            data.seatToken,
            true
          );
          if (typeof ack === 'function') ack({ ok: alive });
        } catch (error) {
          console.error('[chat] chat:heartbeat error:', error);
          if (typeof ack === 'function') ack({ ok: false });
        }
      }
    );

    socket.on('disconnect', async (reason) => {
      console.log('[chat] disconnected:', socket.id, reason);
      if (currentRoomId) {
        socket.leave(currentRoomId);
      }
      if (currentParticipantId) {
        const targetId = currentParticipantId;
        currentParticipantId = null;
        try {
          await releaseSeat(targetId);
        } catch (error) {
          console.error('[chat] releaseSeat on disconnect error:', error);
        }
      }
    });
  });

  return io;
}