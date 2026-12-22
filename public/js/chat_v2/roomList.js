(function () {
  const socket = io({
    path: '/socket.io-v2',
    transports: ['websocket'],
  });

  const roomListEl = document.getElementById('room-list');
  const createFormEl = document.getElementById('create-room-form');
  const createStatusEl = document.getElementById('create-status');
  const refreshBtnEl = document.getElementById('refresh-rooms-btn');
  const activeRoomTitleEl = document.getElementById('active-room-title');
  const roomStatusEl = document.getElementById('room-status');
  const leaveBtnEl = document.getElementById('leave-room-btn');
  const messagesBoxEl = document.getElementById('messages-box');
  const sendFormEl = document.getElementById('send-message-form');
  const senderNameEl = document.getElementById('sender-name');
  const messageBodyEl = document.getElementById('message-body');
  const sendBtnEl = document.getElementById('send-message-btn');

  let currentRoomId = null;
  let currentGeneration = 0;
  const renderedMessageIds = new Set();

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderMessages(messages, generation) {
    if (generation !== currentGeneration) return;
    renderedMessageIds.clear();
    messagesBoxEl.innerHTML = '';
    for (const msg of messages) {
      appendMessage(msg, generation);
    }
  }

  function appendMessage(msg, generation) {
    if (generation !== currentGeneration) return;
    if (!msg || !msg.id || renderedMessageIds.has(msg.id)) return;
    renderedMessageIds.add(msg.id);

    const div = document.createElement('div');
    div.className = 'msg';
    const timeLabel = msg.created_at ? new Date(msg.created_at).toLocaleTimeString() : '';
    div.innerHTML = `
      <div class="meta">${escapeHtml(msg.sender_name || 'ゲスト')} ・ ${escapeHtml(timeLabel)}</div>
      <div>${escapeHtml(msg.body || '')}</div>
    `;
    messagesBoxEl.appendChild(div);
    messagesBoxEl.scrollTop = messagesBoxEl.scrollHeight;
  }

  function setChatEnabled(enabled) {
    messageBodyEl.disabled = !enabled;
    sendBtnEl.disabled = !enabled;
    leaveBtnEl.disabled = !enabled;
  }

  async function fetchRooms() {
    const res = await fetch('/api/chat/v2/rooms');
    const data = await res.json();
    const rooms = Array.isArray(data.rooms) ? data.rooms : [];
    roomListEl.innerHTML = '';

    if (rooms.length === 0) {
      roomListEl.textContent = '現在アクティブなルームはありません。';
      return;
    }

    for (const room of rooms) {
      const item = document.createElement('div');
      item.className = 'room-item';
      const expiresText = new Date(room.expires_at).toLocaleTimeString();
      item.innerHTML = `
        <div><strong>${escapeHtml(room.name)}</strong>（${room.active_seats}/${room.max_seats}席）</div>
        <div class="meta">終了予定: ${escapeHtml(expiresText)}</div>
        <div style="margin-top:6px; display:flex; gap:6px;">
          <input type="password" placeholder="パスワード" data-pw="${escapeHtml(room.id)}" style="flex:1;" />
          <button type="button" data-join="${escapeHtml(room.id)}">入室</button>
        </div>
      `;
      roomListEl.appendChild(item);
    }
  }

  async function attachRoomSocket(roomId, roomName) {
    const generation = ++currentGeneration;
    currentRoomId = roomId;
    renderedMessageIds.clear();
    messagesBoxEl.innerHTML = '';
    activeRoomTitleEl.textContent = `ルーム: ${roomName}`;
    setChatEnabled(true);

    const sessionToken = window.ChatV2RoomView.getSeatToken(roomId);
    socket.emit('room:join', { roomId, sessionToken }, (ack) => {
      if (generation !== currentGeneration) return;
      if (!ack || !ack.ok) {
        roomStatusEl.textContent = (ack && ack.error) || 'リアルタイム接続に失敗しました。';
        return;
      }
      renderMessages(ack.messages || [], generation);
    });
  }

  socket.on('message:new', (msg) => {
    if (!msg || msg.room_id !== currentRoomId) return;
    appendMessage(msg, currentGeneration);
  });

  createFormEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    createStatusEl.textContent = '';

    const payload = {
      name: document.getElementById('room-name').value,
      password: document.getElementById('room-password').value,
      durationMinutes: Number(document.getElementById('room-duration').value),
    };

    const res = await fetch('/api/chat/v2/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();

    if (!res.ok) {
      createStatusEl.textContent = data.error || 'ルーム作成に失敗しました。';
      return;
    }

    createFormEl.reset();
    document.getElementById('room-duration').value = '15';
    createStatusEl.textContent = `「${data.room.name}」を作成しました。`;
    await fetchRooms();
  });

  roomListEl.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-join]');
    if (!btn) return;
    const roomId = btn.getAttribute('data-join');
    const pwInput = roomListEl.querySelector(`input[data-pw="${CSS.escape(roomId)}"]`);
    const password = pwInput ? pwInput.value : '';

    const joined = await window.ChatV2RoomView.enterRoom(roomId, password, roomStatusEl);
    if (!joined) return;

    if (pwInput) pwInput.value = '';
    await attachRoomSocket(joined.roomId, joined.roomName);
    await fetchRooms();
  });

  leaveBtnEl.addEventListener('click', async () => {
    if (!currentRoomId) return;
    const targetRoomId = currentRoomId;
    currentGeneration++;
    currentRoomId = null;
    renderedMessageIds.clear();
    messagesBoxEl.innerHTML = '';
    activeRoomTitleEl.textContent = '未入室';
    setChatEnabled(false);

    await window.ChatV2RoomView.leaveRoom(targetRoomId, roomStatusEl);
    roomStatusEl.textContent = 'ルームから退出しました。';
    await fetchRooms();
  });

  sendFormEl.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!currentRoomId) return;

    const body = messageBodyEl.value.trim();
    if (!body) return;

    const payload = {
      roomId: currentRoomId,
      sessionToken: window.ChatV2RoomView.getSeatToken(currentRoomId),
      senderName: senderNameEl.value.trim() || 'ゲスト',
      body,
    };

    socket.emit('message:send', payload, (ack) => {
      if (!ack || !ack.ok) {
        roomStatusEl.textContent = (ack && ack.error) || '送信に失敗しました。';
        return;
      }
      messageBodyEl.value = '';
    });
  });

  refreshBtnEl.addEventListener('click', () => {
    fetchRooms().catch(() => {});
  });

  fetchRooms().catch(() => {});
})();