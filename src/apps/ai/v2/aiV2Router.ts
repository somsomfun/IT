import express, { NextFunction, Request, Response, Router } from "express";
import {
  renderAiV2Page,
  getConversations,
  postConversation,
  getConversationTurns,
  postConversationTurn,
} from "./aiV2Controller.js";

// 画面用ルーター (/ai/v2)
export const aiV2PageRouter = Router();
aiV2PageRouter.get("/", renderAiV2Page);

// API用ルーター (/api/ai/v2)
const apiRouter = Router();

// JSON本文を16 KiB以内に制限
apiRouter.use(express.json({ limit: "16kb" }));

// 公開環境でのV2 API停止制御
apiRouter.use((_req: Request, res: Response, next: NextFunction): void => {
  const isProduction = process.env.NODE_ENV === "production";
  const isExplicitlyDisabled = process.env.AI_V2_ENABLED === "false";

  if (isProduction || isExplicitlyDisabled) {
    res.status(503).json({
      error: "現在この環境ではAI V2 APIを停止しています。",
    });
    return;
  }
  next();
});

apiRouter.get("/conversations", getConversations);
apiRouter.post("/conversations", postConversation);
apiRouter.get("/conversations/:id/turns", getConversationTurns);
apiRouter.post("/conversations/:id/turns", postConversationTurn);

export default apiRouter;