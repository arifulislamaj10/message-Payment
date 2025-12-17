const express = require('express');
const auth = require('../../middlewares/auth');
const { messageController } = require('../../controllers');
const messageFileUpload = require('../../middlewares/messageFileUpload');
const UPLOADS_FOLDER_MESSAGES = "./public/uploads/messages";
const upload = messageFileUpload(UPLOADS_FOLDER_MESSAGES);

const router = express.Router({ mergeParams: true }); // mergeParams allows access to parent route params

// All routes require authentication
router.use(auth());

// Send a message to a chat
router.post('/', upload.single('file'), messageController.sendMessage);

// Get messages from a chat
router.get('/', messageController.getMessages);

// Mark a specific message as read
router.patch('/:messageId/read', messageController.markMessageAsRead);

// Mark all messages in a chat as read
router.patch('/read-all', messageController.markAllMessagesAsRead);

// Delete a message
router.delete('/:messageId', messageController.deleteMessage);

module.exports = router;