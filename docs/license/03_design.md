# 詳細設計書（03_design.md）

- アプリ名：免許効果測定トレーナー
- アプリ識別名：`license`
- 参照文書：`docs/license/01_request.md`、`docs/license/02_requirements.md`（改訂版）
- 作成日：2026年12月22日
- ステータス：ドラフト（実装前検討用）

---

## 1. システム構成・責務分離

既存プロジェクト（Express / TypeScript / EJS / Neon PostgreSQL / Vercel）に `license` 専用のモジュールを追加し、既存アプリ（TOP、TODO、AI質問、チャット等）のコードを無断変更しない。

### 1.1 ディレクトリ構成案
- `src/apps/license/`
  - `routes.ts`：ルーター（`/license` 配下）
  - `controllers/licenseController.ts`：リクエスト受付・バリデーション呼び出し・ビュー/JSON返却
  - `services/quizService.ts`：出題ロジック・正誤判定・復習抽出・集計（REQ-LICENSE-001, 002, 005）
  - `services/aiAdviceService.ts`：誤答アドバイス生成・タイムアウト制御・フォールバック（REQ-LICENSE-003）
  - `services/draftQuestionService.ts`：（追加B）AI下書き生成・承認フロー（REQ-LICENSE-004）
  - `models/licenseModel.ts`：Neon向けSQL実行（パラメータ化クエリのみ）
- `views/license/`
  - `index.ejs`：問題演習・解答・AIアドバイス・免責表示
  - `history.ejs`：解答/誤答履歴一覧・フィルタ・再出題
  - `drafts.ejs`：（追加B）下書き確認・承認
  - `stats.ejs`：（追加B）集計ダッシュボード
- `public/license/`
  - `app.js` / `style.css`：クライアント側UI制御（エスケープ描画・連打防止）
- `sql/license/`
  - `001_create_tables.sql`
  - `002_seed_questions.sql`（初期問題データ：最低10問以上）
  - `999_rollback.sql`（開発時の切り戻し用・既存テーブル非対象）
- `docs/license/`
  - `03_design.md`

### 1.2 統合時の最小変更点（理由・影響範囲を記録）
- アプリ本体へのルーター登録：`/license` をマウント（既存ルートと衝突しないこと）。
- TOP画面（既存）：`license` へのリンク追加のみ。

---

## 2. ルーティング・画面遷移案

| メソッド & パス | 役割 | 対応要件 |
| :--- | :--- | :--- |
| `GET /license` | 演習画面（テーマ選択・出題・免責表示） | REQ-LICENSE-001, 006 |
| `POST /license/attempts` | 解答送信・正誤判定・履歴保存・（誤答時）AIアドバイス取得 | REQ-LICENSE-001, 003 |
| `GET /license/history` | 履歴/誤答一覧・フィルタ・再出題導線 | REQ-LICENSE-002 |
| `GET /license/drafts` | （追加B）下書き一覧・承認画面 | REQ-LICENSE-004 |
| `POST /license/drafts/:id/approve` | （追加B）承認して通常出題へ昇格 | REQ-LICENSE-004 |
| `GET /license/stats` | （追加B）日別・分野別集計 | REQ-LICENSE-005 |

---

## 3. データベース設計案（`license_` プレフィックス）

既存テーブル・既存データは一切変更しない。

### 3.1 `license_questions`（問題マスタ／下書き管理）
- `id`：主キー（SERIAL / UUID）
- `category`：区分・テーマ（許可リスト検証、例：`signals`, `rules`, `signs`）
- `prompt`：問題文（TEXT, NOT NULL）
- `choices_json`：選択肢配列（JSONB / TEXT）
- `correct_option`：正答キー（VARCHAR, NOT NULL）
- `explanation`：基本解説（TEXT, NOT NULL）
- `status`：`'approved' | 'draft' | 'archived'`（通常出題は `'approved'` のみ）
- `source_type`：`'seed' | 'ai_draft'`
- `created_at`：TIMESTAMPTZ

### 3.2 `license_attempts`（解答・誤答履歴）
- `id`：主キー
- `question_id`：外部キー（`license_questions.id`）
- `selected_option`：選択値（VARCHAR, NOT NULL）
- `is_correct`：BOOLEAN, NOT NULL
- `ai_advice`：AIアドバイス文面（TEXT, NULL可）
- `ai_status`：`'ok' | 'fallback' | 'skipped'`
- `answered_at`：TIMESTAMPTZ, DEFAULT NOW()
- （将来拡張・未確定時）`actor_key`：既存認証/セッション連携が決まるまでの識別子（NULL可）

---

## 4. AIアドバイス設計・フォールバック（REQ-LICENSE-003, 008）

- **呼び出しタイミング**：`POST /license/attempts` で `is_correct === false` の場合のみ実行（正解時は呼ばずコスト・遅延を抑制）。
- **タイムアウト・リトライ**：
  - `AbortController` 等でタイムアウト上限を設定（Vercel Hobby等の実行時間制限内に収めるため、設計暫定値として8秒前後を想定し実環境で調整）。
  - 自動リトライは原則0〜1回まで。
- **フォールバック**：
  - タイムアウト／429／5xx／JSON不正時は **解答履歴と正誤判定の保存はコミットしたまま**、`ai_status = 'fallback'` とし、画面には `license_questions.explanation` と「AIアドバイスを一時取得できません」旨を表示する。
- **プロンプト制約**：問題文・選択肢・誤答理由・復習ポイントのみを渡し、APIキーやDB接続情報は含めない。

---

## 5. セキュリティ・共存・テスト方針

- **入力検証**：`category` は許可リスト、`question_id` は整数/UUID、`selected_option` は当該問題の選択肢に含まれるか検証。
- **XSS/SQLi**：SQLはバインドパラメータのみ。EJSは原則エスケープ出力（`<%= %>`）、クライアントJSは `textContent` ベース。
- **認証/公開範囲**：既存アプリのセッション/認証仕様を確認するまで、非公開の個人情報・本番相当データは投入しない。
- **マイグレーション/切り戻し**：`001_create_tables.sql` 適用後、問題があれば `999_rollback.sql` で `license_` テーブルのみ削除可能にする。
- **回帰テスト（REQ-LICENSE-008）**：`license` 追加前後に、TOP表示、TODO CRUD、AI質問、チャット送受信をローカル＆Vercelで確認。

---

## 6. 実装前の確認タスク（次回・1/12〜）
1. 既存ルーター登録箇所とDB接続プール（Neon）の呼び出し方を確認。
2. 既存AI呼び出しラッパーの有無と環境変数名を確認（シークレットは露出させない）。
3. 初期問題データ（10問以上）の文面・免責表示を確定し、`001_create_tables.sql` から最小構成で実装・早期デプロイ。