import { Router } from "express";
import { renderAiPage, askAi } from "./aiController";

const router = Router();

router.get("/", renderAiPage);
router.post("/ask", askAi);

export default router;