import { Request, Response } from "express";
import {
  listConversations,
  findConversationById,
  createConversation,
  getRecentTurnsForDisplay,
  getRecentTurnsForContext,
  createTurn,
} from "./aiV2Model.js";
import { generateContextualAnswer } from "./aiV2Service.js";

// 正の整数IDかどうかを検証するヘルパー（string | string[] に対応）
function parsePositiveInt(raw: string | string[] | undefined): number | null {
  if (typeof raw !== "string" || !/^[1-9]\d*$/.test(raw)) {
    return null;
  }
  const num = Number(raw);
  return Number.isSafeInteger(num) ? num : null;
}

// GET /ai/v2/（V2画面表示）
export const renderAiV2Page = (_req: Request, res: Response): void => {
  res.render("ai/v2/index", { title: "AIに質問する V2" });
};

// GET /api/ai/v2/conversations（会話一覧）
export const getConversations = async (
  _req: Request,
  res: Response
): Promise<void> => {
  try {
    const items = await listConversations();
    res.status(200).json({ items });
  } catch (err) {
    console.error("[AI V2 getConversations Error]:", err);
    res.status(500).json({ error: "会話一覧の取得に失敗しました。" });
  }
};

// POST /api/ai/v2/conversations（新規会話作成）
export const postConversation = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const rawTitle = req.body?.title;
    if (typeof rawTitle !== "string") {
      res.status(400).json({ error: "会話名を文字列で指定してください。" });
      return;
    }

    const trimmed = rawTitle.trim();
    const codePointLength = Array.from(trimmed).length;
    if (codePointLength < 1 || codePointLength > 50) {
      res.status(400).json({
        error: "会話名は前後空白を除いて1〜50文字で入力してください。",
      });
      return;
    }

    const item = await createConversation(trimmed);
    res.status(201).json({ item });
  } catch (err) {
    console.error("[AI V2 postConversation Error]:", err);
    res.status(500).json({ error: "会話の作成に失敗しました。" });
  }
};

// GET /api/ai/v2/conversations/:id/turns（指定会話の履歴取得：最新20往復・古い順）
export const getConversationTurns = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const conversationId = parsePositiveInt(req.params.id);
    if (conversationId === null) {
      res.status(400).json({ error: "会話IDの形式が不正です。" });
      return;
    }

    const conversation = await findConversationById(conversationId);
    if (!conversation) {
      res.status(404).json({ error: "指定された会話が見つかりません。" });
      return;
    }

    const items = await getRecentTurnsForDisplay(conversationId, 20);
    res.status(200).json({ items });
  } catch (err) {
    console.error("[AI V2 getConversationTurns Error]:", err);
    res.status(500).json({ error: "会話履歴の取得に失敗しました。" });
  }
};

// POST /api/ai/v2/conversations/:id/turns（文脈付き質問送信と1往復保存）
export const postConversationTurn = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    // 1. 会話ID検証
    const conversationId = parsePositiveInt(req.params.id);
    if (conversationId === null) {
      res.status(400).json({ error: "会話IDの形式が不正です。" });
      return;
    }

    // 2. 質問文検証（1〜2,000 Unicodeコードポイント）
    const rawPrompt = req.body?.prompt;
    if (typeof rawPrompt !== "string") {
      res.status(400).json({ error: "質問内容を文字列で指定してください。" });
      return;
    }
    const trimmedPrompt = rawPrompt.trim();
    const promptLength = Array.from(trimmedPrompt).length;
    if (promptLength < 1 || promptLength > 2000) {
      res.status(400).json({
        error: "質問は前後空白を除いて1〜2000文字で入力してください。",
      });
      return;
    }

    // 3. 会話の存在確認
    const conversation = await findConversationById(conversationId);
    if (!conversation) {
      res.status(404).json({ error: "指定された会話が見つかりません。" });
      return;
    }

    // 4. 同じ会話の保存済み最新5往復を取得（古い順）
    const historyTurns = await getRecentTurnsForContext(conversationId, 5);

    // 5. Gemini API呼び出し（空回答時は例外で中断し保存しない）
    const responseText = await generateContextualAnswer(
      historyTurns,
      trimmedPrompt
    );

    // 6. DBへ1往復を保存し、保存完了後に201を返す
    const item = await createTurn(conversationId, trimmedPrompt, responseText);
    res.status(201).json({ item });
  } catch (err: any) {
    console.error("[AI V2 postConversationTurn Error]:", err);
    const status = err?.status || err?.code;

    if (status === 429) {
      res.status(429).json({
        error: "リクエスト上限に達しました。少し時間を置いて再度お試しください。",
      });
      return;
    }
    if (status === 503) {
      res.status(503).json({
        error: "AIサーバーが一時的に混雑しています。時間をおいて再試行してください。",
      });
      return;
    }

    res.status(500).json({
      error: "AIの応答取得または保存に失敗しました。入力内容は保持されています。",
    });
  }
};