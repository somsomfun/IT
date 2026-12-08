document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("ai-form");
  const modelSelect = document.getElementById("model");
  const promptInput = document.getElementById("prompt");
  const charCount = document.getElementById("char-count");
  const errorBox = document.getElementById("error-box");
  const submitBtn = document.getElementById("submit-btn");
  const usedModelBadge = document.getElementById("used-model-badge");
  const answerBox = document.getElementById("answer-box");

  if (!form || !promptInput) return;

  promptInput.addEventListener("input", () => {
    if (charCount) {
      charCount.textContent = `${promptInput.value.length} / 2000`;
    }
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();

    const prompt = promptInput.value.trim();
    const model = modelSelect ? modelSelect.value : "gemini-3.5-flash-lite";

    if (!prompt) {
      if (errorBox) {
        errorBox.textContent = "質問内容を入力してください。";
        errorBox.classList.remove("hidden");
      }
      return;
    }

    if (errorBox) errorBox.classList.add("hidden");
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "送信中...";
    }
    if (answerBox) {
      answerBox.textContent = "AIが回答を生成しています...";
    }

    try {
      const res = await fetch("/ai/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, model }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "エラーが発生しました。");
      }

      if (answerBox) {
        answerBox.textContent = data.answer;
      }
      if (usedModelBadge && data.model) {
        usedModelBadge.textContent = `モデル: ${data.model}`;
        usedModelBadge.classList.remove("hidden");
      }
    } catch (err) {
      if (errorBox) {
        errorBox.textContent = err instanceof Error ? err.message : "通信エラーが発生しました。";
        errorBox.classList.remove("hidden");
      }
      if (answerBox) {
        answerBox.textContent = "回答の取得に失敗しました。";
      }
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "質問を送信する";
      }
    }
  });
});