import { Router } from 'express';
import { getDeltaMessages, renderChatPage } from './chatController.js';

export const chatPageRouter = Router();
chatPageRouter.get('/', renderChatPage);

export const chatApiRouter = Router();
chatApiRouter.get('/messages', getDeltaMessages);