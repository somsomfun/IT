(() => {
  const ROOM_ID = 'general';
  const SYNC_INTERVAL_MS = 3000;
  const HEARTBEAT_INTERVAL_MS = 20000;

  const statusEl = document.getElementById('connection-status');
  const fullBannerEl = document.getElementById('full-banner');
  const fullMessageEl = document.getElementById('full-message');
  const retryJoinBtn = document.getElementById('retry-join-btn');
  const errorBannerEl = document.getElementById('error-banner');
  const messageListEl = document.getElementById('message-list');
  const chatFormEl = document.getElementById('chat-form');
  const usernameInputEl = document.getElementById('username-input');
  const contentInputEl = document.getElementById('content-input');
  const sendBtnEl = document.getElementById('send-btn');

  let joined = false;
  let participantId = null;
  let seatToken = null;
  let lastMessageId = 0;
  let syncTimer = null;
  let heartbeatTimer = null;
  const renderedMessageIds = new Set();

  // WebSocket限定で1回だけ初期化
  const socket = io({
    transports: ['websocket'],
  });

  function setStatus(text) {
    statusEl.textContent = text;
  }

  function showError(message) {
    errorBannerEl.textContent = message;
    errorBannerEl.style.display = 'block';
  }

  function clearError() {
    errorBannerEl.textContent = '';
    errorBannerEl.style.display = 'none';
  }

  function showFull(message) {
    fullMessageEl.textContent = message;
    fullBannerEl.style.display = 'block';
  }

  function hideFull() {
    fullBannerEl.style.display = 'none';
  }

  function setFormEnabled(enabled) {
    usernameInputEl.disabled = !enabled;
    contentInputEl.disabled = !enabled;
    sendBtnEl.disabled = !enabled;
  }

  function clearMessagesView() {
    renderedMessageIds.clear();
    lastMessageId = 0;
    messageListEl.textContent = '';
  }

  function formatDateTime(isoString) {
    try {
      const d = new Date(isoString);
      return d.toLocaleString('ja-JP');
    } catch {
      return isoString;
    }
  }

  // XSS対策: textContent のみを使用してメッセージを描画
  function appendMessageIfNew(msg) {
    if (!msg || typeof msg.id !== 'number') return;
    if (renderedMessageIds.has(msg.id)) return;

    renderedMessageIds.add(msg.id);
    if (msg.id > lastMessageId) {
      lastMessageId = msg.id;
    }

    const li = document.createElement('li');
    li.className = 'message-item';
    li.dataset.messageId = String(msg.id);

    const metaDiv = document.createElement('div');
    metaDiv.className = 'message-meta';
    metaDiv.textContent = `${msg.username} ・ ${formatDateTime(msg.createdAt)}`;

    const bodyDiv = document.createElement('div');
    bodyDiv.className = 'message-body';
    bodyDiv.textContent = msg.content;

    li.appendChild(metaDiv);
    li.appendChild(bodyDiv);
    messageListEl.appendChild(li);
    messageListEl.scrollTop = messageListEl.scrollHeight;
  }

  function stopBackgroundTimers() {
    if (syncTimer) {
      clearInterval(syncTimer);
      syncTimer = null;
    }
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  }

  function startBackgroundTimers() {
    stopBackgroundTimers();

    // 複数インスタンス間のDB差分同期（3秒間隔）
    syncTimer = setInterval(async () => {
      if (!joined || !participantId || !seatToken) return;
      try {
        const params = new URLSearchParams({
          roomId: ROOM_ID,
          participantId,
          seatToken,
          afterId: String(lastMessageId),
        });
        const res = await fetch(`/api/chat/messages?${params.toString()}`);
        if (res.status === 403) {
          // 席期限切れ等
          joined = false;
          setFormEnabled(false);
          clearMessagesView();
          requestJoin();
          return;
        }
        if (!res.ok) return;
        const data = await res.json();
        if (data.ok && Array.isArray(data.messages)) {
          data.messages.forEach(appendMessageIfNew);
        }
      } catch {
        // 一時的な通信失敗は次回ポーリングで再試行
      }
    }, SYNC_INTERVAL_MS);

    // 席の有効期限延長ハートビート（20秒間隔）
    heartbeatTimer = setInterval(() => {
      if (!joined || !socket.connected || !participantId || !seatToken) return;
      socket.emit(
        'chat:heartbeat',
        { roomId: ROOM_ID, participantId, seatToken },
        (ack) => {
          if (!ack || !ack.ok) {
            joined = false;
            setFormEnabled(false);
            clearMessagesView();
            requestJoin();
          }
        }
      );
    }, HEARTBEAT_INTERVAL_MS);
  }

  function requestJoin() {
    if (!socket.connected) return;
    setStatus('入室確認中...');
    setFormEnabled(false);
    clearError();

    socket.emit('chat:join', { roomId: ROOM_ID }, (ack) => {
      if (!ack || !ack.ok) {
        joined = false;
        participantId = null;
        seatToken = null;
        stopBackgroundTimers();
        clearMessagesView();

        if (ack && ack.reason === 'ROOM_FULL') {
          setStatus('満席（入室制限中）');
          showFull(ack.message || '現在満席のため入室できません。');
        } else {
          setStatus('入室失敗');
          showError((ack && ack.message) || '入室処理に失敗しました。');
        }
        return;
      }

      // 入室許可
      joined = true;
      participantId = ack.participantId;
      seatToken = ack.seatToken;
      hideFull();
      clearError();
      clearMessagesView();
      setStatus('入室済み（接続中）');
      setFormEnabled(true);

      if (Array.isArray(ack.messages)) {
        ack.messages.forEach(appendMessageIfNew);
      }

      startBackgroundTimers();
    });
  }

  // Socketイベントリスナーはトップレベルで1回だけ登録
  socket.on('connect', () => {
    requestJoin();
  });

  socket.on('disconnect', () => {
    joined = false;
    setFormEnabled(false);
    stopBackgroundTimers();
    setStatus('切断されました（再接続待機中...）');
  });

  socket.on('connect_error', () => {
    joined = false;
    setFormEnabled(false);
    stopBackgroundTimers();
    setStatus('WebSocket接続エラー');
    showError(
      'リアルタイム接続（WebSocket）に失敗しました。ネットワーク環境を確認して再読み込みしてください。'
    );
  });

  socket.on('chat:message', (msg) => {
    // 未入室（満席制限中など）の場合は受信表示しない
    if (!joined) return;
    appendMessageIfNew(msg);
  });

  retryJoinBtn.addEventListener('click', () => {
    if (socket.connected) {
      requestJoin();
    } else {
      socket.connect();
    }
  });

  chatFormEl.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!joined || !socket.connected) {
      showError('未入室または切断中のため送信できません。');
      return;
    }

    const username = usernameInputEl.value;
    const content = contentInputEl.value;
    if (!username.trim() || !content.trim()) {
      showError('ユーザー名とコメントを入力してください。');
      return;
    }

    clearError();
    sendBtnEl.disabled = true;

    socket.emit(
      'chat:send',
      {
        roomId: ROOM_ID,
        participantId,
        seatToken,
        username,
        content,
      },
      (ack) => {
        sendBtnEl.disabled = !joined;
        if (!ack || !ack.ok) {
          showError((ack && ack.message) || '送信に失敗しました。');
          if (ack && ack.reason === 'UNAUTHORIZED') {
            joined = false;
            setFormEnabled(false);
            clearMessagesView();
            requestJoin();
          }
          return;
        }

        // 送信成功時は入力欄をクリアし、重複排除付きで表示
        contentInputEl.value = '';
        if (ack.message) {
          appendMessageIfNew(ack.message);
        }
      }
    );
  });
})();