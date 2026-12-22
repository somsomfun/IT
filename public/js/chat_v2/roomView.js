(function () {
  const STORAGE_PREFIX = 'chat_v2_seat:';

  function saveSeatToken(roomId, token) {
    sessionStorage.setItem(`${STORAGE_PREFIX}${roomId}`, token);
  }

  function loadSeatToken(roomId) {
    return sessionStorage.getItem(`${STORAGE_PREFIX}${roomId}`);
  }

  function clearSeatToken(roomId) {
    sessionStorage.removeItem(`${STORAGE_PREFIX}${roomId}`);
  }

  window.ChatV2RoomView = {
    async enterRoom(roomId, password, statusEl) {
      const resumeToken = loadSeatToken(roomId);
      const res = await fetch(`/api/chat/v2/rooms/${encodeURIComponent(roomId)}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password, resumeToken }),
      });
      const data = await res.json();

      if (!res.ok) {
        if (data.code === 'ROOM_CLOSED') {
          clearSeatToken(roomId);
        }
        if (statusEl) {
          statusEl.textContent = data.error || '入室できませんでした。';
        }
        return null;
      }

      saveSeatToken(roomId, data.sessionToken);
      if (statusEl) {
        statusEl.textContent = data.rejoined
          ? `「${data.roomName}」へ同じ席で再入室しました。`
          : `「${data.roomName}」へ入室しました。`;
      }
      return data;
    },

    async leaveRoom(roomId, statusEl) {
      const sessionToken = loadSeatToken(roomId);
      clearSeatToken(roomId);

      if (!sessionToken) {
        return;
      }

      const res = await fetch(`/api/chat/v2/rooms/${encodeURIComponent(roomId)}/leave`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionToken }),
      });

      if (!res.ok && statusEl) {
        const data = await res.json().catch(() => ({}));
        statusEl.textContent = data.error || '退出処理に失敗しました。';
      }
    },

    getSeatToken: loadSeatToken,
    clearSeatToken,
  };
})();