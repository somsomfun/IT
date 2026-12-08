# リアルタイムチャット機能 実装手順書 (`04_implementation.md`)

## 工程一覧とトレーサビリティ

| 工程 | 内容 | 対応 REQ / DES | 主な対象ファイル |
| :--- | :--- | :--- | :--- |
| **工程 A** | ブランチ作成・`socket.io` 導入・`/chat` 最小表示・WebSocket接続・Vercel早期デプロイ | REQ-CHAT-001, 010 / DES-CHAT-001, 007 | `package.json`, `index.ts`, `src/apps/chat/chatRouter.ts`, `views/chat/index.ejs`, `public/chat/chat.js` |
| **工程 B** | Neon DB テーブル作成（SQL適用）・Model層実装（席管理・保存・履歴取得） | REQ-CHAT-004, 005, 008 / DES-CHAT-003, 005 | `sql/chat/040_create_chat_tables.sql`, `src/apps/chat/chatModel.ts` |
| **工程 C** | サーバー検証・DB保存後の同一ルーム配信・2タブ送受信確認 | REQ-CHAT-002, 003, 004, 009 / DES-CHAT-002, 006 | `src/apps/chat/chatService.ts`, `views/chat/index.ejs`, `public/chat/chat.js` |
| **工程 D** | 定員5名制限・6人目満席表示・切断席解放・再入室・ハートビート回収 | REQ-CHAT-007, 008, 009 / DES-CHAT-005, 006 | `src/apps/chat/chatService.ts`, `public/chat/chat.js` |
| **工程 E** | 複数インスタンス向け DB差分同期・2プロセス検証・既存機能回帰確認 | REQ-CHAT-006, 008 / DES-CHAT-004 | `src/apps/chat/chatController.ts`, `src/apps/chat/chatRouter.ts`, `public/chat/chat.js` |
| **工程 F** | Vercel 再デプロイ・公開URLでの実機検証・ログ確認 | REQ-CHAT-010 / DES-CHAT-007 | Vercel ダッシュボード・公開URL |

---

## 工程 A：環境準備・`socket.io` 導入・早期デプロイ接続確認

### 目的
作業用ブランチを作成し、`socket.io` をインストールする。`/chat` の画面表示と WebSocket 限定接続（`transports: ["websocket"]`）を実装し、早期に Vercel へデプロイして実環境で `101 Switching Protocols` の接続確立を確認する。

### 実行コマンド（プロジェクトルートで実行）
```bash
git checkout -b feat/chat-realtime
npm install socket.io