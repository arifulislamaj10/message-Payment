const express = require('express');
const auth = require('../../middlewares/auth');
const validate = require('../../middlewares/validate');
const { chatController } = require('../../controllers');

const router = express.Router();

// All routes require authentication
router.use(auth());

// Create a new chat (one-to-one or group)
router.post('/', chatController.createChat);

// Get all chats for a user
router.get('/', chatController.getChats);

// Get a specific chat by ID
router.get('/:chatId', chatController.getChatById);

// Group chat specific routes
router.patch('/:chatId/group/add-user', chatController.addUserToGroup);
router.patch('/:chatId/group/remove-user', chatController.removeUserFromGroup);
router.patch('/:chatId/leave', chatController.leaveGroupChat);
router.delete('/:chatId', chatController.deleteChat);

module.exports = router;