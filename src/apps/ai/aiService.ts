import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

const ALLOWED_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
] as const;

export type AllowedModel = (typeof ALLOWED_MODELS)[number];

export async function generateAiAnswer(
  prompt: string,
  requestedModel?: string
): Promise<{ answer: string; model: AllowedModel }> {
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
  return { answer, model };
}