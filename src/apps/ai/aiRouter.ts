import { Router } from "express";
import { renderAiPage, askAi, fetchHistories } from "./aiController.js";

const router = Router();

router.get("/", renderAiPage);
router.post("/ask", askAi);
router.get("/histories", fetchHistories);

export default router;