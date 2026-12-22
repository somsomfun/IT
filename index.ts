import express, { NextFunction, Request, Response } from 'express';
import { createServer } from 'node:http';
import path from 'path';
import { pool } from './db.js';
import todoRouter from './src/apps/todo/todoRouter.js';
import aiRouter from './src/apps/ai/aiRouter.js';
import aiV2ApiRouter, { aiV2PageRouter } from './src/apps/ai/v2/aiV2Router.js';
import { chatApiRouter, chatPageRouter } from './src/apps/chat/chatRouter.js';
import { initChatSocket } from './src/apps/chat/chatService.js';
import { chatV2ApiRouter, chatV2PageRouter } from './src/apps/chat_v2/chatV2Controller.js';
import { initChatV2Socket } from './src/apps/chat_v2/chatV2Socket.js';

const app = express(); // Expressアプリケーションを作成
const httpServer = createServer(app); // Socket.IO統合用HTTPサーバー
const port: number = Number(process.env.PORT) || 3000; // ローカルで使用するポート番号

// Socket.IO 初期化（WebSocket限定）
initChatSocket(httpServer);
initChatV2Socket(httpServer);

// ------------------------------
// Expressの基本設定
// ------------------------------
app.use(express.urlencoded({ extended: true })); // フォームから送信されたデータを受け取れるようにする
app.use('/api/ai/v2', aiV2ApiRouter); // V2のAPI（16 KiB制限・停止制御付き）
app.use(express.json()); // JSON形式のリクエストボディを受け取れるようにする
app.use(express.static(path.join(process.cwd(), 'public'))); // CSSや画像などの静的ファイルを公開する
app.set('view engine', 'ejs'); // テンプレートエンジンにEJSを設定
app.set('views', path.join(process.cwd(), 'views')); // EJSファイルを保存するフォルダーを指定

// 不正なJSONボディに対する400エラーハンドラ
app.use((err: unknown, _req: Request, res: Response, next: NextFunction): void => {
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({
      ok: false,
      error: {
        code: 'INVALID_JSON',
        message: 'リクエストボディのJSON形式が不正です。',
      },
    });
    return;
  }
  next(err);
});

// ------------------------------
// ルーティング
// ------------------------------

// 「/」にアクセスされたときの処理
app.get('/', (req: Request, res: Response): void => {
  res.send('Hello World!');
});

// 「/api/db-check」にアクセスされたときの処理（Neon接続確認用）
app.get('/api/db-check', async (_req: Request, res: Response) => {
  try {
    const result = await pool.query('SELECT 1 AS connection_test');
    res.json({
      status: 'ok',
      database: result.rows[0].connection_test === 1 ? 'connected' : 'error',
    });
  } catch (error) {
    console.error('DB接続確認に失敗しました', error);
    res.status(503).json({ status: 'error', database: 'unavailable' });
  }
});

// 「/db-sample」にアクセスされたときの処理（商品一覧表示用）
app.get('/db-sample', async (_req: Request, res: Response) => {
  try {
    const result = await pool.query('SELECT id, name, price FROM products ORDER BY id ASC');
    res.render('db-sample', { products: result.rows });
  } catch (error) {
    console.error('商品一覧の取得に失敗しました', error);
    res.status(500).send('データベースエラーが発生しました');
  }
});

// 「/todo」にアクセスされたときの処理（TODOアプリ画面）
app.get('/todo', (_req: Request, res: Response): void => {
  res.render('todo/index');
});

// 「/api/v1/todos」および「/api/v2/todos」のAPIルーティング
app.use('/api/v1/todos', todoRouter);
app.use('/api/v2/todos', todoRouter);
app.use('/ai/v2', aiV2PageRouter);
app.use('/ai', aiRouter);

// 「/chat」および「/api/chat」のルーティング
app.use('/chat', chatPageRouter);
app.use('/api/chat', chatApiRouter);

// 「/chat/v2」および「/api/chat/v2」のルーティング
app.use('/chat/v2', chatV2PageRouter);
app.use('/api/chat/v2', chatV2ApiRouter);

// ------------------------------
// サーバー起動（ローカル実行時のみ）
// ------------------------------
if (process.env.VERCEL !== '1') {
  httpServer.listen(port, (): void => {
    console.log(`Server started: http://localhost:${port}`);
  });
}

export default httpServer;