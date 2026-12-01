import { Pool } from 'pg';

export interface TodoTask {
  id: number;
  title: string;
  is_completed: boolean;
  created_at: string;
  updated_at: string;
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

export async function findAllTodos(): Promise<TodoTask[]> {
  const result = await pool.query<TodoTask>(
    `SELECT id, title, is_completed, created_at, updated_at
     FROM todo_tasks
     ORDER BY is_completed ASC, id DESC`
  );
  return result.rows;
}

export async function createTodo(title: string): Promise<TodoTask> {
  const result = await pool.query<TodoTask>(
    `INSERT INTO todo_tasks (title)
     VALUES ($1)
     RETURNING id, title, is_completed, created_at, updated_at`,
    [title]
  );
  return result.rows[0];
}

export async function updateTodoCompleted(
  id: number,
  isCompleted: boolean
): Promise<TodoTask | null> {
  const result = await pool.query<TodoTask>(
    `UPDATE todo_tasks
     SET is_completed = $1, updated_at = NOW()
     WHERE id = $2
     RETURNING id, title, is_completed, created_at, updated_at`,
    [isCompleted, id]
  );
  return result.rows[0] ?? null;
}

export async function deleteTodoById(id: number): Promise<boolean> {
  const result = await pool.query(
    `DELETE FROM todo_tasks WHERE id = $1`,
    [id]
  );
  return (result.rowCount ?? 0) > 0;
}