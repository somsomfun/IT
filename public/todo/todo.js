const PRIORITY_LABELS = {
  high: '高',
  medium: '中',
  low: '低',
};

class TodoApi {
  constructor(baseUrl = '/api/v2/todos') {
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

  async list(filters = {}) {
    const params = new URLSearchParams();
    if (filters.status && filters.status !== 'all') {
      params.set('status', filters.status);
    }
    if (filters.priority && filters.priority !== 'all') {
      params.set('priority', filters.priority);
    }
    const queryString = params.toString();
    const path = queryString ? `?${queryString}` : '';
    const data = await this.request(path, { method: 'GET' });
    return data.items;
  }

  async create(title, priority = 'medium') {
    const data = await this.request('', {
      method: 'POST',
      body: JSON.stringify({ title, priority }),
    });
    return data.item;
  }

  async update(id, fields) {
    const data = await this.request(`/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(fields),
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
  const prioritySelect = document.getElementById('todo-priority');
  const submitBtn = document.getElementById('todo-submit');
  const filterStatus = document.getElementById('filter-status');
  const filterPriority = document.getElementById('filter-priority');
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

  function getCurrentFilters() {
    return {
      status: filterStatus.value,
      priority: filterPriority.value,
    };
  }

  function renderTodos(items) {
    listEl.innerHTML = '';
    const remaining = items.filter((item) => !item.is_completed).length;
    countEl.textContent = `表示中：未完了 ${remaining} 件 / 全 ${items.length} 件`;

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
          await api.update(item.id, { is_completed: checkbox.checked });
          await loadTodos();
        } catch (err) {
          checkbox.checked = !checkbox.checked;
          showError(err.message);
        } finally {
          checkbox.disabled = false;
        }
      });

      const priorityKey = PRIORITY_LABELS[item.priority] ? item.priority : 'medium';
      const badge = document.createElement('span');
      badge.className = `priority-badge priority-${priorityKey}`;
      badge.textContent = PRIORITY_LABELS[priorityKey];

      const titleSpan = document.createElement('span');
      titleSpan.className = 'todo-title-text';
      titleSpan.textContent = item.title;

      label.appendChild(checkbox);
      label.appendChild(badge);
      label.appendChild(titleSpan);

      const actions = document.createElement('div');
      actions.className = 'todo-actions';

      const inlinePriority = document.createElement('select');
      inlinePriority.className = 'priority-select-inline';
      inlinePriority.setAttribute('aria-label', '優先度変更');
      for (const [val, text] of Object.entries(PRIORITY_LABELS)) {
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = `優先度:${text}`;
        if (val === priorityKey) {
          opt.selected = true;
        }
        inlinePriority.appendChild(opt);
      }
      inlinePriority.addEventListener('change', async () => {
        inlinePriority.disabled = true;
        showError('');
        try {
          await api.update(item.id, { priority: inlinePriority.value });
          await loadTodos();
        } catch (err) {
          showError(err.message);
          inlinePriority.disabled = false;
        }
      });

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

      actions.appendChild(inlinePriority);
      actions.appendChild(deleteBtn);

      li.appendChild(label);
      li.appendChild(actions);
      listEl.appendChild(li);
    }
  }

  async function loadTodos() {
    setLoading(true);
    showError('');
    try {
      const items = await api.list(getCurrentFilters());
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
    const priority = prioritySelect.value;
    if (!title) {
      showError('タスク名を入力してください。');
      titleInput.focus();
      return;
    }

    submitBtn.disabled = true;
    showError('');
    try {
      await api.create(title, priority);
      titleInput.value = '';
      prioritySelect.value = 'medium';
      await loadTodos();
      titleInput.focus();
    } catch (err) {
      showError(err.message);
    } finally {
      submitBtn.disabled = false;
    }
  });

  filterStatus.addEventListener('change', () => {
    loadTodos();
  });

  filterPriority.addEventListener('change', () => {
    loadTodos();
  });

  loadTodos();
});