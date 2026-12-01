# TODOアプリ（V1）実装計画書

## 1. 実装ステップ
1. **DB スキーマ構築**：Neon `Primary` ブランチ（`neondb`）にて `sql/todo/020_create_todo_tasks.sql` を実行し、`todo_tasks` テーブルと複合インデックスを作成する。
2. **バックエンド実装**：`todoModel.ts`（DB アクセス層）→ `todoController.ts`（バリデーション・エラーハンドリング）→ `todoRouter.ts` → `index.ts` への組み込みの順に実装する。
3. **フロントエンド実装**：`views/todo/index.ejs` で画面構造とスタイルを定義し、`public/todo/todo.js` に `TodoApi` クラスと非同期 UI 更新処理を実装する。
4. **ビルド・結合テスト**：`npm run build` による TypeScript コンパイル確認後、画面操作および API 境界値テストを実施する。
5. **バージョン管理・デプロイ**：`feature/todo-app` ブランチへコミット・プッシュし、Pull Request 経由で `main` へ統合後、Vercel 上で本番動作確認を行う。