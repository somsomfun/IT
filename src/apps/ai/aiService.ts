import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({});

const ALLOWED_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-2.5-flash",
] as const;

export type AllowedModel = (typeof ALLOWED_MODELS)[number];

export async function generateAiAnswer(
  prompt: string,
  requestedModel?: string
): Promise<{ answer: string; model: AllowedModel }> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY が .env に設定されていません。");
  }

  const model: AllowedModel =
    requestedModel && (ALLOWED_MODELS as readonly string[]).includes(requestedModel)
      ? (requestedModel as AllowedModel)
      : "gemini-2.5-flash";

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      systemInstruction:
        "あなたは親切なAIアシスタントです。ユーザーの質問に対して、日本語で分かりやすく簡潔に回答してください。",
    },
  });

  const answer = response.text?.trim();
  if (!answer) {
    throw new Error("AIからの回答が空でした。");
  }

  return { answer, model };
}