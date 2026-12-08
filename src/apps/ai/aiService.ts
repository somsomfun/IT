import { GoogleGenAI } from "@google/genai";
import { pool } from "../../db"; // ※既存の db.ts のエクスポート名に合わせて調整

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

const ALLOWED_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
] as const;

export type AllowedModel = (typeof ALLOWED_MODELS)[number];

export interface AiHistory {
  id: number;
  prompt: string;
  answer: string;
  model: string;
  created_at: string;
}

export async function generateAiAnswer(
  prompt: string,
  requestedModel?: string
): Promise<{ answer: string; model: AllowedModel; history: AiHistory }> {
  const model: AllowedModel = ALLOWED_MODELS.includes(
    requestedModel as AllowedModel
  )
    ? (requestedModel as AllowedModel)
    : "gemini-3.5-flash-lite";

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
  });

  const answer = response.text ?? "回答を生成できませんでした。";

  // Neon DB に質問と回答を保存
  const result = await pool.query<AiHistory>(
    `INSERT INTO ai_histories (prompt, answer, model)
     VALUES ($1, $2, $3)
     RETURNING id, prompt, answer, model, created_at`,
    [prompt, answer, model]
  );

  return { answer, model, history: result.rows[0] };
}

export async function getAiHistories(limit = 20): Promise<AiHistory[]> {
  const result = await pool.query<AiHistory>(
    `SELECT id, prompt, answer, model, created_at
     FROM ai_histories
     ORDER BY created_at DESC
     LIMIT $1`,
    [limit]
  );
  return result.rows;
}