import { pool } from "../../../../db.js";

export interface AiConversation {
  id: number;
  title: string;
  created_at: string;
}

export interface AiConversationTurn {
  id: number;
  conversation_id: number;
  prompt: string;
  response_text: string;
  created_at: string;
}

export interface ContextTurn {
  prompt: string;
  response_text: string;
}

// 会話一覧を取得（新しい順）
export async function listConversations(): Promise<AiConversation[]> {
  const result = await pool.query<AiConversation>(
    `SELECT id, title, created_at
     FROM ai_conversations
     ORDER BY id DESC`
  );
  return result.rows;
}

// ID指定で会話1件を取得（存在確認用）
export async function findConversationById(
  id: number
): Promise<AiConversation | null> {
  const result = await pool.query<AiConversation>(
    `SELECT id, title, created_at
     FROM ai_conversations
     WHERE id = $1`,
    [id]
  );
  return result.rows[0] ?? null;
}

// 新規会話を作成
export async function createConversation(
  title: string
): Promise<AiConversation> {
  const result = await pool.query<AiConversation>(
    `INSERT INTO ai_conversations (title)
     VALUES ($1)
     RETURNING id, title, created_at`,
    [title]
  );
  return result.rows[0];
}

// 指定会話の最新20往復を取得し、古い順（昇順）に並べて返す（画面表示用）
export async function getRecentTurnsForDisplay(
  conversationId: number,
  limit = 20
): Promise<AiConversationTurn[]> {
  const result = await pool.query<AiConversationTurn>(
    `SELECT id, conversation_id, prompt, response_text, created_at
     FROM (
       SELECT id, conversation_id, prompt, response_text, created_at
       FROM ai_conversation_turns
       WHERE conversation_id = $1
       ORDER BY id DESC
       LIMIT $2
     ) AS recent_turns
     ORDER BY id ASC`,
    [conversationId, limit]
  );
  return result.rows;
}

// 指定会話の最新5往復を取得し、古い順（昇順）に並べて返す（Gemini送信文脈用）
export async function getRecentTurnsForContext(
  conversationId: number,
  limit = 5
): Promise<ContextTurn[]> {
  const result = await pool.query<ContextTurn>(
    `SELECT prompt, response_text
     FROM (
       SELECT id, prompt, response_text
       FROM ai_conversation_turns
       WHERE conversation_id = $1
       ORDER BY id DESC
       LIMIT $2
     ) AS context_turns
     ORDER BY id ASC`,
    [conversationId, limit]
  );
  return result.rows;
}

// 1往復の質問と回答を保存する
export async function createTurn(
  conversationId: number,
  prompt: string,
  responseText: string
): Promise<AiConversationTurn> {
  const result = await pool.query<AiConversationTurn>(
    `INSERT INTO ai_conversation_turns (conversation_id, prompt, response_text)
     VALUES ($1, $2, $3)
     RETURNING id, conversation_id, prompt, response_text, created_at`,
    [conversationId, prompt, responseText]
  );
  return result.rows[0];
}