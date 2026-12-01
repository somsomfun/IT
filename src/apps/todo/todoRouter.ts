import { Router } from 'express';
import {
  getTodos,
  postTodo,
  patchTodo,
  deleteTodo,
} from './todoController.js';

const router = Router();

router.get('/', getTodos);
router.post('/', postTodo);
router.patch('/:id', patchTodo);
router.delete('/:id', deleteTodo);

export default router;