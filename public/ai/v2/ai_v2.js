(() => {
  const convListEl = document.getElementById("conv-list");
  const newConvFormEl = document.getElementById("new-conv-form");
  const newConvTitleEl = document.getElementById("new-conv-title");
  const createConvBtnEl = document.getElementById("create-conv-btn");

  const chatHeaderEl = document.getElementById("chat-header");
  const turnsContainerEl = document.getElementById("turns-container");
  const errorBannerEl = document.getElementById("error-banner");

  const askFormEl = document.getElementById("ask-form");
  const promptInputEl = document.getElementById("prompt-input");
  const sendBtnEl = document.getElementById("send-btn");

  let conversations = [];
  let selectedConversationId = null;
  let isSubmitting = false;

  function showError(message) {
    errorBannerEl.textContent = message;
    errorBannerEl.style.display = "block";
  }

  function clearError() {
    errorBannerEl.textContent = "";
    errorBannerEl.style.display = "none";
  }

  function setBusyState(busy) {
    isSubmitting = busy;
    newConvTitleEl.disabled = busy;
    createConvBtnEl.disabled = busy;

    const hasSelection = selectedConversationId !== null;
    promptInputEl.disabled = busy || !hasSelection;
    sendBtnEl.disabled = busy || !hasSelection;
    sendBtnEl.textContent = busy ? "送信中..." : "送信";
  }

  // 会話一覧の描画（XSS対策のため textContent のみ使用）
  function renderConversationList() {
    convListEl.innerHTML = "";
    for (const conv of conversations) {
      const li = document.createElement("li");
      li.className = "conv-item";
      if (conv.id === selectedConversationId) {
        li.classList.add("active");
      }
      li.textContent = conv.title;
      li.addEventListener("click", () => {
        if (isSubmitting) return;
        selectConversation(conv.id);
      });
      convListEl.appendChild(li);
    }
  }

  // 履歴（最新20往復・古い順）の描画
  function renderTurns(turns) {
    turnsContainerEl.innerHTML = "";
    if (!turns || turns.length === 0) {
      const emptyDiv = document.createElement("div");
      emptyDiv.className = "empty-message";
      emptyDiv.textContent = "まだやり取りがありません。下の欄から質問を送ってみましょう。";
      turnsContainerEl.appendChild(emptyDiv);
      return;
    }

    for (const turn of turns) {
      const block = document.createElement("div");
      block.className = "turn-block";

      const userDiv = document.createElement("div");
      userDiv.className = "msg-user";
      userDiv.textContent = turn.prompt;

      const modelDiv = document.createElement("div");
      modelDiv.className = "msg-model";
      modelDiv.textContent = turn.response_text;

      block.appendChild(userDiv);
      block.appendChild(modelDiv);
      turnsContainerEl.appendChild(block);
    }

    turnsContainerEl.scrollTop = turnsContainerEl.scrollHeight;
  }

  // 会話選択と履歴再取得
  async function selectConversation(conversationId) {
    clearError();
    selectedConversationId = conversationId;
    const conv = conversations.find((c) => c.id === conversationId);
    chatHeaderEl.textContent = conv ? conv.title : "会話";
    renderConversationList();
    setBusyState(false);

    try {
      const res = await fetch(`/api/ai/v2/conversations/${conversationId}/turns`);
      const data = await res.json();
      if (!res.ok) {
        showError(data.error || "履歴の取得に失敗しました。");
        return;
      }
      renderTurns(data.items);
    } catch (_err) {
      showError("通信エラーにより履歴を取得できませんでした。");
    }
  }

  // 会話一覧の取得
  async function loadConversations(preferredId = null) {
    try {
      const res = await fetch("/api/ai/v2/conversations");
      const data = await res.json();
      if (!res.ok) {
        showError(data.error || "会話一覧の取得に失敗しました。");
        return;
      }
      conversations = data.items || [];
      renderConversationList();

      if (conversations.length > 0) {
        const targetId =
          preferredId && conversations.some((c) => c.id === preferredId)
            ? preferredId
            : conversations[0].id;
        await selectConversation(targetId);
      } else {
        selectedConversationId = null;
        chatHeaderEl.textContent = "会話を作成してください";
        setBusyState(false);
      }
    } catch (_err) {
      showError("サーバーとの通信に失敗しました。");
    }
  }

  // 新規会話の作成
  newConvFormEl.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    clearError();

    const title = newConvTitleEl.value.trim();
    if (Array.from(title).length < 1 || Array.from(title).length > 50) {
      showError("会話名は前後空白を除いて1〜50文字で入力してください。");
      return;
    }

    setBusyState(true);
    try {
      const res = await fetch("/api/ai/v2/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      const data = await res.json();
      if (!res.ok) {
        // 失敗時は入力を残す
        showError(data.error || "会話の作成に失敗しました。");
        return;
      }

      newConvTitleEl.value = "";
      await loadConversations(data.item.id);
    } catch (_err) {
      showError("通信エラーにより会話を作成できませんでした。入力内容は保持されています。");
    } finally {
      setBusyState(false);
    }
  });

  // 質問の送信
  askFormEl.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (isSubmitting || selectedConversationId === null) return;
    clearError();

    const prompt = promptInputEl.value.trim();
    const len = Array.from(prompt).length;
    if (len < 1 || len > 2000) {
      showError("質問は前後空白を除いて1〜2000文字で入力してください。");
      return;
    }

    const targetConvId = selectedConversationId;
    setBusyState(true);

    try {
      const res = await fetch(`/api/ai/v2/conversations/${targetConvId}/turns`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      });
      const data = await res.json();

      if (!res.ok) {
        // 失敗時は入力欄をクリアせず保持する（自動再送しない）
        showError(data.error || "回答の取得または保存に失敗しました。入力内容は保持されています。");
        return;
      }

      // 201成功時のみ入力欄をクリアして最新履歴を再描画
      promptInputEl.value = "";
      await selectConversation(targetConvId);
    } catch (_err) {
      showError("通信エラーが発生しました。入力内容は保持されています。");
    } finally {
      setBusyState(false);
      promptInputEl.focus();
    }
  });

  // 初期ロード
  loadConversations();
})();