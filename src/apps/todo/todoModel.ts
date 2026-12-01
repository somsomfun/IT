import { pool } from '../../../db.js';

export type TodoPriority = 'high' | 'medium' | 'low';

export interface TodoTask {
  id: number;
  title: string;
  is_completed: boolean;
  priority: TodoPriority;
  created_at: string;
  updated_at: string;
}

export interface TodoFilterOptions {
  status?: 'all' | 'active' | 'completed';
  priority?: 'all' | TodoPriority;
}

export async function findAllTodos(filter: TodoFilterOptions = {}): Promise<TodoTask[]> {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filter.status === 'active') {
    conditions.push('is_completed = FALSE');
  } else if (filter.status === 'completed') {
    conditions.push('is_completed = TRUE');
  }

  if (filter.priority && filter.priority !== 'all') {
    params.push(filter.priority);
    conditions.push(`priority = $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const query = `
    SELECT id, title, is_completed, priority, created_at, updated_at
    FROM todo_tasks
    ${whereClause}
    ORDER BY
      is_completed ASC,
      CASE priority
        WHEN 'high' THEN 1
        WHEN 'medium' THEN 2
        WHEN 'low' THEN 3
        ELSE 4
      END ASC,
      id DESC
  `;

  const result = await pool.query<TodoTask>(query, params);
  return result.rows;
}

export async function createTodo(
  title: string,
  priority: TodoPriority = 'medium'
): Promise<TodoTask> {
  const query = `
    INSERT INTO todo_tasks (title, priority)
    VALUES ($1, $2)
    RETURNING id, title, is_completed, priority, created_at, updated_at
  `;
  const result = await pool.query<TodoTask>(query, [title, priority]);
  return result.rows[0];
}

export async function updateTodo(
  id: number,
  updates: { is_completed?: boolean; priority?: TodoPriority }
): Promise<TodoTask | null> {
  const setClauses: string[] = [];
  const params: unknown[] = [];

  if (typeof updates.is_completed === 'boolean') {
    params.push(updates.is_completed);
    setClauses.push(`is_completed = $${params.length}`);
  }

  if (updates.priority) {
    params.push(updates.priority);
    setClauses.push(`priority = $${params.length}`);
  }

  if (setClauses.length === 0) {
    return null;
  }

  setClauses.push('updated_at = NOW()');
  params.push(id);

  const query = `
    UPDATE todo_tasks
    SET ${setClauses.join(', ')}
    WHERE id = $${params.length}
    RETURNING id, title, is_completed, priority, created_at, updated_at
  `;

  const result = await pool.query<TodoTask>(query, params);
  return result.rows[0] ?? null;
}

export async function deleteTodoById(id: number): Promise<boolean> {
  const query = `DELETE FROM todo_tasks WHERE id = $1`;
  const result = await pool.query(query, [id]);
  return (result.rowCount ?? 0) > 0;
}