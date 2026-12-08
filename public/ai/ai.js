document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("ai-form");
  const modelSelect = document.getElementById("model");
  const promptInput = document.getElementById("prompt");
  const charCount = document.getElementById("char-count");
  const errorBox = document.getElementById("error-box");
  const submitBtn = document.getElementById("submit-btn");
  const usedModelBadge = document.getElementById("used-model-badge");
  const answerBox = document.getElementById("answer-box");

  // TODO追加UI
  const todoAddPanel = document.getElementById("todo-add-panel");
  const todoTitleInput = document.getElementById("todo-title-input");
  const todoTitleCount = document.getElementById("todo-title-count");
  const todoPrioritySelect = document.getElementById("todo-priority-select");
  const addTodoBtn = document.getElementById("add-todo-btn");
  const todoAddStatus = document.getElementById("todo-add-status");

  // 履歴UI
  const historyList = document.getElementById("history-list");
  const refreshHistoryBtn = document.getElementById("refresh-history-btn");

  if (!form || !promptInput) return;

  function updateTodoCharCount() {
    if (todoTitleInput && todoTitleCount) {
      todoTitleCount.textContent = `${todoTitleInput.value.length} / 100`;
    }
  }

  // AI回答から100文字以内のタスク候補文字列を生成
  function extractTaskCandidate(text) {
    const firstLine = text
      .split(/\r?\n/)
      .map((line) => line.replace(/^[-*•#\d.\s]+/, "").trim())
      .find((line) => line.length > 0);
    const base = firstLine || text.trim();
    return base.slice(0, 100);
  }

  function showTodoPanelWithText(answerText) {
    if (!todoAddPanel || !todoTitleInput) return;
    todoTitleInput.value = extractTaskCandidate(answerText);
    updateTodoCharCount();
    if (todoAddStatus) todoAddStatus.classList.add("hidden");
    todoAddPanel.classList.remove("hidden");
  }

  promptInput.addEventListener("input", () => {
    if (charCount) {
      charCount.textContent = `${promptInput.value.length} / 2000`;
    }
  });

  if (todoTitleInput) {
    todoTitleInput.addEventListener("input", updateTodoCharCount);
  }

  // TODO登録APIへ送信（/todo/api/todos と /todo/api の両方に対応）
  async function postNewTodo(title, priority) {
    const endpoints = ["/todo/api/todos", "/todo/api"];
    let lastError = "タスクの登録に失敗しました。";

    for (const url of endpoints) {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, priority }),
      });

      if (res.status === 404) continue;

      const data = await res.json();
      if (!res.ok || !data.ok) {
        lastError = data?.error?.message || lastError;
        throw new Error(lastError);
      }
      return data;
    }
    throw new Error(lastError);
  }

  if (addTodoBtn && todoTitleInput && todoPrioritySelect) {
    addTodoBtn.addEventListener("click", async () => {
      const title = todoTitleInput.value.trim();
      const priority = todoPrioritySelect.value;

      if (!title) {
        if (todoAddStatus) {
          todoAddStatus.textContent = "タスク名を入力してください。";
          todoAddStatus.className = "text-xs font-medium text-red-600";
        }
        return;
      }

      addTodoBtn.disabled = true;
      addTodoBtn.textContent = "登録中...";
      if (todoAddStatus) todoAddStatus.classList.add("hidden");

      try {
        await postNewTodo(title, priority);
        if (todoAddStatus) {
          todoAddStatus.textContent = `TODOに追加しました：「${title}」`;
          todoAddStatus.className = "text-xs font-medium text-emerald-700";
        }
      } catch (err) {
        if (todoAddStatus) {
          todoAddStatus.textContent =
            err instanceof Error ? err.message : "登録エラーが発生しました。";
          todoAddStatus.className = "text-xs font-medium text-red-600";
        }
      } finally {
        addTodoBtn.disabled = false;
        addTodoBtn.textContent = "TODOに追加";
      }
    });
  }

  // 履歴一覧の取得と描画
  async function loadHistories() {
    if (!historyList) return;
    try {
      const res = await fetch("/ai/histories");
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "履歴の取得に失敗しました。");
      }

      const items = data.histories || [];
      if (items.length === 0) {
        historyList.innerHTML =
          '<p class="text-sm text-slate-400">まだ質問履歴はありません。</p>';
        return;
      }

      historyList.innerHTML = "";
      items.forEach((item) => {
        const card = document.createElement("div");
        card.className =
          "rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 space-y-2";

        const header = document.createElement("div");
        header.className = "flex items-center justify-between gap-2 text-xs text-slate-500";
        const dateStr = item.created_at
          ? new Date(item.created_at).toLocaleString("ja-JP")
          : "";
        header.innerHTML = `<span>${dateStr}</span><span class="bg-white border border-slate-200 px-2 py-0.5 rounded">${item.model}</span>`;

        const qEl = document.createElement("p");
        qEl.className = "text-sm font-semibold text-slate-800";
        qEl.textContent = `Q: ${item.prompt}`;

        const aEl = document.createElement("p");
        aEl.className = "text-xs text-slate-600 whitespace-pre-wrap line-clamp-3";
        aEl.textContent = item.answer;

        const actions = document.createElement("div");
        actions.className = "flex items-center gap-2 pt-1";

        const loadBtn = document.createElement("button");
        loadBtn.type = "button";
        loadBtn.className =
          "text-xs font-medium text-blue-600 hover:text-blue-800 underline";
        loadBtn.textContent = "回答欄に読み込む / TODO化";
        loadBtn.addEventListener("click", () => {
          promptInput.value = item.prompt;
          if (charCount) charCount.textContent = `${promptInput.value.length} / 2000`;
          if (answerBox) answerBox.textContent = item.answer;
          if (usedModelBadge) {
            usedModelBadge.textContent = `モデル: ${item.model}`;
            usedModelBadge.classList.remove("hidden");
          }
          showTodoPanelWithText(item.answer);
          window.scrollTo({ top: 0, behavior: "smooth" });
        });

        actions.appendChild(loadBtn);
        card.append(header, qEl, aEl, actions);
        historyList.appendChild(card);
      });
    } catch (err) {
      historyList.innerHTML = `<p class="text-sm text-red-600">${
        err instanceof Error ? err.message : "履歴の読み込みに失敗しました。"
      }</p>`;
    }
  }

  if (refreshHistoryBtn) {
    refreshHistoryBtn.addEventListener("click", loadHistories);
  }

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

      showTodoPanelWithText(data.answer);
      loadHistories();
    } catch (err) {
      if (errorBox) {
        errorBox.textContent =
          err instanceof Error ? err.message : "通信エラーが発生しました。";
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

  // 初回ロード時に履歴を取得
  loadHistories();
});