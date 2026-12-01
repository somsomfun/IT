import { Request, Response } from 'express';
import {
  findAllTodos,
  createTodo,
  updateTodoCompleted,
  deleteTodoById,
} from './todoModel.js';

function parsePositiveInt(raw: string | string[] | undefined): number | null {
  if (typeof raw !== 'string' || !/^[1-9]\d*$/.test(raw)) {
    return null;
  }
  const num = Number(raw);
  return Number.isSafeInteger(num) ? num : null;
}

export async function getTodos(_req: Request, res: Response): Promise<void> {
  try {
    const items = await findAllTodos();
    res.status(200).json({
      ok: true,
      data: { items },
    });
  } catch (error) {
    console.error('Failed to fetch todos:', error);
    res.status(500).json({
      ok: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'タスク一覧の取得に失敗しました。',
      },
    });
  }
}

export async function postTodo(req: Request, res: Response): Promise<void> {
  const rawTitle = req.body?.title;

  if (typeof rawTitle !== 'string') {
    res.status(400).json({
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'title は文字列で指定してください。',
      },
    });
    return;
  }

  const title = rawTitle.trim();
  if (title.length === 0) {
    res.status(422).json({
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'タスク名を入力してください。',
      },
    });
    return;
  }

  if (title.length > 100) {
    res.status(422).json({
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'タスク名は100文字以内で入力してください。',
      },
    });
    return;
  }

  try {
    const item = await createTodo(title);
    res.status(201).json({
      ok: true,
      data: { item },
    });
  } catch (error) {
    console.error('Failed to create todo:', error);
    res.status(500).json({
      ok: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'タスクの登録に失敗しました。',
      },
    });
  }
}

export async function patchTodo(req: Request, res: Response): Promise<void> {
  const id = parsePositiveInt(req.params.id);
  if (id === null) {
    res.status(400).json({
      ok: false,
      error: {
        code: 'INVALID_ID',
        message: 'IDは正の整数で指定してください。',
      },
    });
    return;
  }

  const isCompleted = req.body?.is_completed;
  if (typeof isCompleted !== 'boolean') {
    res.status(400).json({
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'is_completed は真偽値（boolean）で指定してください。',
      },
    });
    return;
  }

  try {
    const item = await updateTodoCompleted(id, isCompleted);
    if (!item) {
      res.status(404).json({
        ok: false,
        error: {
          code: 'NOT_FOUND',
          message: '指定されたタスクが見つかりません。',
        },
      });
      return;
    }

    res.status(200).json({
      ok: true,
      data: { item },
    });
  } catch (error) {
    console.error('Failed to update todo:', error);
    res.status(500).json({
      ok: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'タスクの更新に失敗しました。',
      },
    });
  }
}

export async function deleteTodo(req: Request, res: Response): Promise<void> {
  const id = parsePositiveInt(req.params.id);
  if (id === null) {
    res.status(400).json({
      ok: false,
      error: {
        code: 'INVALID_ID',
        message: 'IDは正の整数で指定してください。',
      },
    });
    return;
  }

  try {
    const deleted = await deleteTodoById(id);
    if (!deleted) {
      res.status(404).json({
        ok: false,
        error: {
          code: 'NOT_FOUND',
          message: '指定されたタスクが見つかりません。',
        },
      });
      return;
    }

    res.status(200).json({
      ok: true,
      data: { deleted_id: id },
    });
  } catch (error) {
    console.error('Failed to delete todo:', error);
    res.status(500).json({
      ok: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'タスクの削除に失敗しました。',
      },
    });
  }
}