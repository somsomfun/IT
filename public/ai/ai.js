document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("aiForm");
  const promptInput = document.getElementById("prompt");
  const modelSelect = document.getElementById("model");
  const charCount = document.getElementById("charCount");
  const submitBtn = document.getElementById("submitBtn");
  const errorBox = document.getElementById("errorBox");
  const answerBox = document.getElementById("answerBox");
  const usedModelBadge = document.getElementById("usedModelBadge");

  promptInput.addEventListener("input", () => {
    charCount.textContent = `${promptInput.value.length} / 2000`;
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorBox.classList.add("hidden");

    const prompt = promptInput.value.trim();
    const model = modelSelect.value;

    if (!prompt) {
      errorBox.textContent = "質問内容を入力してください。";
      errorBox.classList.remove("hidden");
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = "AIが回答を生成中...";
    usedModelBadge.classList.add("hidden");
    answerBox.textContent = "考え中です...";

    try {
      const response = await fetch("/ai/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, model }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        errorBox.textContent = data.error || "エラーが発生しました。";
        errorBox.classList.remove("hidden");
        answerBox.textContent = "回答を取得できませんでした。";
        return;
      }

      answerBox.textContent = data.answer;
      usedModelBadge.textContent = `モデル: ${data.model}`;
      usedModelBadge.classList.remove("hidden");
    } catch (err) {
      errorBox.textContent = "通信エラーが発生しました。";
      errorBox.classList.remove("hidden");
      answerBox.textContent = "通信エラーが発生しました。";
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "質問を送信する";
    }
  });
});