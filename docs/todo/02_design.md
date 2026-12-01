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