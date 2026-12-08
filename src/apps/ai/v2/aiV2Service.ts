import { GoogleGenAI } from "@google/genai";
import { ContextTurn } from "./aiV2Model.js";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

const MODEL_NAME = "gemini-3.5-flash-lite";

export interface GeminiContent {
  role: "user" | "model";
  parts: Array<{ text: string }>;
}

// 過去の最新5往復（古い順）＋今回の質問から、Geminiに渡す contents 配列を組み立てる
export function buildGeminiContents(
  historyTurns: ContextTurn[],
  currentPrompt: string
): GeminiContent[] {
  const contents: GeminiContent[] = [];

  for (const turn of historyTurns) {
    contents.push({
      role: "user",
      parts: [{ text: turn.prompt }],
    });
    contents.push({
      role: "model",
      parts: [{ text: turn.response_text }],
    });
  }

  contents.push({
    role: "user",
    parts: [{ text: currentPrompt }],
  });

  return contents;
}

// 文脈付きでGeminiに質問し、空でない回答テキストを返す
export async function generateContextualAnswer(
  historyTurns: ContextTurn[],
  currentPrompt: string
): Promise<string> {
  const contents = buildGeminiContents(historyTurns, currentPrompt);

  const response = await ai.models.generateContent({
    model: MODEL_NAME,
    contents,
  });

  const answerText = (response.text ?? "").trim();
  if (answerText.length === 0) {
    throw new Error("Gemini returned an empty response.");
  }

  return answerText;
}