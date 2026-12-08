# リアルタイムチャット機能 設計書 (`03_design.md`)

## 1. 設計項目と要件の対応表（トレーサビリティ）

| 設計ID | 対応要件ID | 設計対象 | 概要 |
| :--- | :--- | :--- | :--- |
| **DES-CHAT-001** | REQ-CHAT-001 | ルーティング・画面表示 | `GET /chat` で `views/chat/index.ejs` をレンダリングし、`public/chat/chat.js` および `/socket.io/socket.io.js` を読み込む。 |
| **DES-CHAT-002** | REQ-CHAT-002, REQ-CHAT-003, REQ-CHAT-004 | Socketイベント・投稿処理 | `chat:send` イベントで入力検証・DB保存（INSERT）を行い、成功時のみ同一ルームへ `chat:message` を配信し、送信元へ ack を返す。 |
| **DES-CHAT-003** | REQ-CHAT-005 | 履歴取得と重複排除 | 入室許可時の ack（または `GET /api/chat/messages`）で最新20件を古い順（昇順）に返却し、クライアント側で投稿ID（`id`）による重複排除とソートを行う。 |
| **DES-CHAT-004** | REQ-CHAT-006 | 複数インスタンス間同期 | Redis を使わず **Neon DB 同期（差分ポーリング）** を採用。入室中のクライアントが一定間隔（3秒ごと）で `lastMessageId` 以降の新着を取得し、投稿IDで重複排除して統合する。 |
| **DES-CHAT-005** | REQ-CHAT-007, REQ-CHAT-008 | 定員管理（最大5名）と席回収 | `chat_rooms` テーブルの行ロック（`FOR UPDATE`）を用いたトランザクションで席確認・確保を原子的に実行。ハートビートによる有効期限延長と期限切れ席の回収を行う。 |
| **DES-CHAT-006** | REQ-CHAT-009 | 入力検証・セキュリティ・例外処理 | 文字列型・前後空白除去・文字数制限（名前20文字・本文200文字）のサーバー側検証、EJS `<%= %>` と JS `textContent` によるXSS防止、HTTP/Socket双方の例外捕捉。 |
| **DES-CHAT-007** | REQ-CHAT-010 | Vercel Functions 起動・再接続設計 | `index.ts` で `http.Server` に Socket.IO（`transports: ["websocket"]`）を統合して `export default httpServer` とし、ローカル時のみ `listen` する。切断時は送信停止→自動再接続→再入室→履歴復元を実行。 |

---

## 2. アーキテクチャおよびファイル構成・責務

既存の TODO アプリ（`src/apps/todo/`）のレイヤー分離を踏襲し、チャット機能を `src/apps/chat/` 配下に分割配置する。

### 2.1. ファイル一覧と責務
| 区分 | ファイルパス | 責務 |
| :--- | :--- | :--- |
| **ルーター** | `src/apps/chat/chatRouter.ts` | `/chat`（画面）および `/api/chat/*`（履歴同期API等）のルート定義。 |
| **コントローラー** | `src/apps/chat/chatController.ts` | HTTPリクエストのパラメータ検証、資格確認、`chatModel` 呼び出し、JSON/HTML応答、エラー時の `next(err)` 連携。 |
| **サービス** | `src/apps/chat/chatService.ts` | Socket.IO サーバーのイベント登録（`connection`, `chat:join`, `chat:send`, `chat:heartbeat`, `disconnect`）、入室制御、投稿検証、配信制御。 |
| **モデル** | `src/apps/chat/chatModel.ts` | `db.ts` の `pool` を利用した SQL 実行。原子的席確保・解放・期限回収、メッセージ保存、最新20件取得・差分取得。 |
| **ビュー** | `views/chat/index.ejs` | チャット画面HTML。接続状態バナー、満席案内エリア（再試行ボタン付）、エラー表示欄、メッセージ一覧、投稿フォーム。 |
| **クライアントJS** | `public/chat/chat.js` | `io({ transports: ["websocket"] })` 接続管理、リスナー重複登録防止、状態遷移（接続中/入室済/満席/切断中）、描画（`textContent`）、差分同期タイマー、ハートビート送信。 |
| **DB定義SQL** | `sql/chat/040_create_chat_tables.sql` | `chat_rooms`、`chat_participants`、`chat_messages` テーブルおよびインデックス定義、初期ルーム（`general`）登録。 |
| **サーバー統合** | `index.ts` | `createServer(app)` で HTTP サーバーを生成して `initChatSocket(httpServer)` を呼び出し、チャットルーターをマウント。Vercel 用に `export default httpServer` を公開。 |

### 2.2. URL登録順と既存ルート・エラーハンドリングへの影響
`index.ts` 内のミドルウェア・ルーター登録順序は以下の通りとする。

1. `express.urlencoded` / `express.json` / 構文エラーハンドラー（既存維持）
2. `express.static(path.join(process.cwd(), 'public'))` → `/chat/chat.js` 等の静的ファイルを配信
3. Socket.IO エンジン（`httpServer` にアタッチ） → `/socket.io/*` の WebSocket ハンドシェイクを処理
4. 既存ルート（`/`, `/api/db-check`, `/db-sample`, `/todo`, `/api/v1/todos`, `/api/v2/todos`, `/ai/v2`, `/ai`）
5. **新規追加**: `app.use('/chat', chatPageRouter)` および `app.use('/api/chat', chatApiRouter)`
6. **既存維持・補足**: 既存の404挙動やエラー処理を壊さないよう、チャットAPIのエラーはコントローラー内で捕捉して適切なHTTPステータス（400/403/500/503）を返す。

---

## 3. インターフェース仕様（HTTP API / Socket.IO イベント）

本設計では **「Socket接続（`connect`）」** と **「ルーム参加（`chat:join`）」** を明確に区別する。接続直後は未入室状態であり、サーバーから入室許可（`ok: true`）を得るまで履歴閲覧・新着受信・投稿は一切許可しない。

### 3.1. HTTP エンドポイント一覧
| メソッド | パス | 認可・参加資格検証 | 正常応答 | エラー応答 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/chat` | 不要（画面枠の取得のみ。満席判定は Socket 入室時に行う） | `200 OK` (`views/chat/index.ejs` レンダリング) | `500` (レンダリング失敗時) |
| `GET` | `/api/chat/messages` | **必須**: クエリ `roomId`, `participantId`, `seatToken`, `afterId` を受け取り、`chat_participants` テーブルで「有効期限内かつ一致する席レコード」が存在するか DB 検証する。 | `200 OK` `{ ok: true, messages: [...] }`（`afterId` より大きい投稿を昇順で最大20件） | `400` (パラメータ不正)<br>`403` (参加資格なし/期限切れ)<br>`503` (DB障害) |

### 3.2. Socket.IO イベント一覧（`transports: ["websocket"]` 限定）

| イベント名 | 方向 | Payload（送信データ） | Ack / 応答形式 | 失敗時の挙動 |
| :--- | :--- | :--- | :--- | :--- |
| `chat:join` | Client → Server | `{ roomId: string, participantId?: string }` | `{ ok: true, participantId: string, seatToken: string, messages: Message[] }`<br>または<br>`{ ok: false, reason: 'ROOM_FULL' \| 'DB_ERROR' \| 'INVALID_INPUT', message: string }` | `ROOM_FULL` 時は `socket.join(roomId)` を行わず、クライアントは満席案内を表示し履歴・投稿を無効化。`DB_ERROR` 時はエラー案内を表示。 |
| `chat:send` | Client → Server | `{ roomId: string, participantId: string, seatToken: string, username: string, content: string }` | `{ ok: true, message: Message }`<br>または<br>`{ ok: false, reason: 'UNAUTHORIZED' \| 'VALIDATION_ERROR' \| 'DB_ERROR', message: string }` | 検証失敗・資格なし・DB保存失敗時は **配信（`chat:message`）を一切行わず**、ack で送信元のみにエラー理由を返す。 |
| `chat:message` | Server → Room | `{ id: number, roomId: string, username: string, content: string, createdAt: string }` | なし（ブロードキャスト通知） | クライアントは `id` が描画済みなら無視し、未描画なら末尾に追加描画する。 |
| `chat:heartbeat` | Client → Server | `{ roomId: string, participantId: string, seatToken: string }` | `{ ok: boolean }` | `ok: false`（席が期限切れ等で喪失）の場合、クライアントは未入室状態に戻し再入室を試みる。 |

---

## 4. データベース設計（Neon / PostgreSQL）

`db.ts` の `pool`（`max: 2`）の制約を考慮し、クエリはすべてパラメータ化（`$1, $2...`）し、トランザクション時間を極小化する。

### 4.1. テーブル定義（`sql/chat/040_create_chat_tables.sql`）

1. **`chat_rooms`（ルーム管理・排他ロック用）**
   * `room_id VARCHAR(50) PRIMARY KEY`（初期値 `'general'` を事前登録）
   * `max_capacity INTEGER NOT NULL DEFAULT 5`
   * `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
2. **`chat_participants`（共有参加席管理）**
   * `participant_id UUID PRIMARY KEY`
   * `room_id VARCHAR(50) NOT NULL REFERENCES chat_rooms(room_id) ON DELETE CASCADE`
   * `seat_token UUID NOT NULL`（HTTP差分取得・送信時の本人資格証明用）
   * `socket_id VARCHAR(100) NOT NULL`
   * `expires_at TIMESTAMPTZ NOT NULL`（席の有効期限：現在時刻 + 45秒）
   * `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   * インデックス: `CREATE INDEX idx_chat_participants_room_expires ON chat_participants (room_id, expires_at);`
3. **`chat_messages`（チャット履歴）**
   * `id BIGSERIAL PRIMARY KEY`（時系列順序および重複排除の基準ID）
   * `room_id VARCHAR(50) NOT NULL REFERENCES chat_rooms(room_id) ON DELETE CASCADE`
   * `username VARCHAR(20) NOT NULL`
   * `content VARCHAR(200) NOT NULL`
   * `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   * インデックス: `CREATE INDEX idx_chat_messages_room_id_desc ON chat_messages (room_id, id DESC);`

### 4.2. 最新20件を古い順（昇順）に取得するSQL方針
サブクエリで `id DESC LIMIT 20` により最新20件を抽出したうえで、外側のクエリで `ORDER BY id ASC` により古い順に並べ替える。
```sql
SELECT id, room_id, username, content, created_at
FROM (
  SELECT id, room_id, username, content, created_at
  FROM chat_messages
  WHERE room_id = $1
  ORDER BY id DESC
  LIMIT 20
) recent
ORDER BY id ASC;