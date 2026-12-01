# TODOアプリ（V1）基本設計・詳細設計書

## 1. アーキテクチャ・ディレクトリ構成
```text
index.ts                         # Express エントリポイント（/todo, /api/v1/todos マウント）
src/apps/todo/
  ├── todoRouter.ts              # ルーティング定義
  ├── todoController.ts          # バリデーション・HTTP レスポンス制御
  └── todoModel.ts               # PostgreSQL クエリ実行（CRUD）
views/todo/index.ejs             # 画面テンプレート（EJS）
public/todo/todo.js              # フロントエンド API クライアント・DOM 制御
sql/todo/020_create_todo_tasks.sql # DDL（テーブル・インデックス定義）

---

## V2 設計追記
- **DBスキーマ拡張 (`sql/todo/021_add_priority_to_todo_tasks.sql`)**:
  - `todo_tasks` テーブルに `priority VARCHAR(10) NOT NULL DEFAULT 'medium' CHECK (priority IN ('high', 'medium', 'low'))` およびインデックス `idx_todo_tasks_priority` を追加。
- **API 設計 (`/api/v2/todos`)**:
  - `GET /api/v2/todos?status=active|completed|all&priority=high|medium|low|all`: クエリパラメータによる絞り込みと優先度順ソートに対応。
  - `POST /api/v2/todos`: `title` と `priority`（省略時は `medium`）を受け取り登録。
  - `PATCH /api/v2/todos/:id`: `is_completed` および `priority` の部分更新に対応。