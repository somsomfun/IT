import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { messageService, MessageServiceError } from './services/messageService.js';
import { seatService } from './services/seatService.js';

let ioInstance: Server | null = null;

export function getChatV2Socket(): Server | null {
  return ioInstance;
}

export function initChatV2Socket(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    path: '/socket.io-v2',
    transports: ['websocket'],
  });

  io.on('connection', (socket) => {
    socket.on(
      'room:join',
      async (
        payload: { roomId?: string; sessionToken?: string },
        ack?: (res: { ok: boolean; error?: string; messages?: unknown[] }) => void
      ) => {
        try {
          const roomId = typeof payload?.roomId === 'string' ? payload.roomId : '';
          const sessionToken =
            typeof payload?.sessionToken === 'string' ? payload.sessionToken : '';

          const seat = await seatService.authorizeSeat({ roomId, sessionToken });
          if (!seat) {
            ack?.({ ok: false, error: '入室資格が確認できませんでした。' });
            return;
          }

          for (const currentRoom of socket.rooms) {
            if (currentRoom !== socket.id) {
              await socket.leave(currentRoom);
            }
          }

          const roomChannel = `chat_v2:room:${roomId}`;
          await socket.join(roomChannel);
          socket.data.roomId = roomId;
          socket.data.sessionToken = sessionToken;

          const messages = await messageService.getHistory({ roomId, sessionToken });
          ack?.({ ok: true, messages });
        } catch (err) {
          const msg =
            err instanceof MessageServiceError ? err.message : 'ルーム参加に失敗しました。';
          ack?.({ ok: false, error: msg });
        }
      }
    );

    socket.on(
      'message:send',
      async (
        payload: { roomId?: string; sessionToken?: string; senderName?: string; body?: string },
        ack?: (res: { ok: boolean; error?: string; message?: unknown }) => void
      ) => {
        try {
          const roomId =
            typeof payload?.roomId === 'string' && payload.roomId
              ? payload.roomId
              : String(socket.data.roomId || '');
          const sessionToken =
            typeof payload?.sessionToken === 'string' && payload.sessionToken
              ? payload.sessionToken
              : String(socket.data.sessionToken || '');

          const saved = await messageService.createMessage({
            roomId,
            sessionToken,
            senderName: payload?.senderName,
            body: payload?.body,
          });

          const roomChannel = `chat_v2:room:${roomId}`;
          io.to(roomChannel).emit('message:new', saved);
          ack?.({ ok: true, message: saved });
        } catch (err) {
          const msg =
            err instanceof MessageServiceError ? err.message : 'メッセージ送信に失敗しました。';
          ack?.({ ok: false, error: msg });
        }
      }
    );
  });

  ioInstance = io;
  return io;
}