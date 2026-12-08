import { Request, Response } from "express";
import { generateAiAnswer, getAiHistories } from "./aiService.js";

// 画面表示 (GET /ai)
export const renderAiPage = (req: Request, res: Response): void => {
  res.render("ai/index", { title: "AIに質問する" });
};

// 質問送信処理 (POST /ai/ask)
export const askAi = async (req: Request, res: Response): Promise<void> => {
  try {
    const rawPrompt = req.body?.prompt;
    const requestedModel =
      typeof req.body?.model === "string" ? req.body.model : undefined;

    if (typeof rawPrompt !== "string" || rawPrompt.trim().length === 0) {
      res
        .status(400)
        .json({ success: false, error: "質問内容を入力してください。" });
      return;
    }

    const prompt = rawPrompt.trim();
    if (prompt.length > 2000) {
      res
        .status(400)
        .json({ success: false, error: "質問は2000文字以内で入力してください。" });
      return;
    }

    const { answer, model, history } = await generateAiAnswer(
      prompt,
      requestedModel
    );
    res.status(200).json({ success: true, answer, model, history });
  } catch (err: any) {
    console.error("[AI Ask Error]:", err);
    const status = err?.status || err?.code;

    if (status === 429) {
      res.status(429).json({
        success: false,
        error: "リクエスト上限に達しました。少し時間を置いて再度お試しください。",
      });
      return;
    }
    if (status === 503) {
      res.status(503).json({
        success: false,
        error: "AIサーバーが一時的に混雑しています。時間をおいて再試行してください。",
      });
      return;
    }

    res.status(500).json({
      success: false,
      error: "AIの応答取得中にエラーが発生しました。APIキーや設定を確認してください。",
    });
  }
};

// 履歴一覧取得処理 (GET /ai/histories)
export const fetchHistories = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const histories = await getAiHistories(20);
    res.status(200).json({ success: true, histories });
  } catch (err: any) {
    console.error("[AI History Fetch Error]:", err);
    res.status(500).json({
      success: false,
      error: "履歴の取得中にエラーが発生しました。",
    });
  }
};