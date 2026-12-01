class TodoApi {
  constructor(baseUrl = '/api/v1/todos') {
    this.baseUrl = baseUrl;
  }

  async request(path = '', options = {}) {
    const response = await fetch(`${this.baseUrl}${path}`, {
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      ...options,
    });

    const payload = await response.json();
    if (!response.ok || !payload.ok) {
      const message = payload?.error?.message || `APIエラー (${response.status})`;
      throw new Error(message);
    }
    return payload.data;
  }

  async list() {
    const data = await this.request('', { method: 'GET' });
    return data.items;
  }

  async create(title) {
    const data = await this.request('', {
      method: 'POST',
      body: JSON.stringify({ title }),
    });
    return data.item;
  }

  async toggleCompleted(id, isCompleted) {
    const data = await this.request(`/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_completed: isCompleted }),
    });
    return data.item;
  }

  async remove(id) {
    return this.request(`/${id}`, { method: 'DELETE' });
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const api = new TodoApi();
  const form = document.getElementById('todo-form');
  const titleInput = document.getElementById('todo-title');
  const submitBtn = document.getElementById('todo-submit');
  const errorBox = document.getElementById('todo-error');
  const loadingBox = document.getElementById('todo-loading');
  const emptyBox = document.getElementById('todo-empty');
  const listEl = document.getElementById('todo-list');
  const countEl = document.getElementById('todo-count');

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = !message;
  }

  function setLoading(isLoading) {
    loadingBox.hidden = !isLoading;
  }

  function renderTodos(items) {
    listEl.innerHTML = '';
    const remaining = items.filter((item) => !item.is_completed).length;
    countEl.textContent = `未完了 ${remaining} 件 / 全 ${items.length} 件`;

    if (items.length === 0) {
      emptyBox.hidden = false;
      return;
    }
    emptyBox.hidden = true;

    for (const item of items) {
      const li = document.createElement('li');
      li.className = `todo-item${item.is_completed ? ' is-completed' : ''}`;

      const label = document.createElement('label');
      label.className = 'todo-label';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = Boolean(item.is_completed);
      checkbox.addEventListener('change', async () => {
        checkbox.disabled = true;
        showError('');
        try {
          await api.toggleCompleted(item.id, checkbox.checked);
          await loadTodos();
        } catch (err) {
          checkbox.checked = !checkbox.checked;
          showError(err.message);
        } finally {
          checkbox.disabled = false;
        }
      });

      const titleSpan = document.createElement('span');
      titleSpan.className = 'todo-title-text';
      titleSpan.textContent = item.title;

      label.appendChild(checkbox);
      label.appendChild(titleSpan);

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'btn-delete';
      deleteBtn.textContent = '削除';
      deleteBtn.addEventListener('click', async () => {
        deleteBtn.disabled = true;
        showError('');
        try {
          await api.remove(item.id);
          await loadTodos();
        } catch (err) {
          showError(err.message);
          deleteBtn.disabled = false;
        }
      });

      li.appendChild(label);
      li.appendChild(deleteBtn);
      listEl.appendChild(li);
    }
  }

  async function loadTodos() {
    setLoading(true);
    showError('');
    try {
      const items = await api.list();
      renderTodos(items);
    } catch (err) {
      showError(err.message);
    } finally {
      setLoading(false);
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const title = titleInput.value.trim();
    if (!title) {
      showError('タスク名を入力してください。');
      titleInput.focus();
      return;
    }

    submitBtn.disabled = true;
    showError('');
    try {
      await api.create(title);
      titleInput.value = '';
      await loadTodos();
      titleInput.focus();
    } catch (err) {
      showError(err.message);
    } finally {
      submitBtn.disabled = false;
    }
  });

  loadTodos();
});