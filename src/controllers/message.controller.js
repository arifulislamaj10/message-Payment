const httpStatus = require('http-status');
const catchAsync = require('../utils/catchAsync');
const { messageService } = require('../services');
const { Chat } = require('../models');

const sendMessage = catchAsync(async (req, res) => {
  const { chatId } = req.params;
  const { content, messageType, replyTo } = req.body;
  
  // Handle file upload if present
  let fileUrl = null;
  let fileName = null;
  let fileSize = null;
  
  if (req.file) {
    fileUrl = `/uploads/${req.file.filename}`;
    fileName = req.file.originalname;
    fileSize = req.file.size;
  }
  
  const message = await messageService.createMessage(
    chatId, 
    req.user.id, 
    content, 
    messageType, 
    fileUrl, 
    fileName, 
    fileSize, 
    replyTo
  );
  
  // Emit the message to the chat room via Socket.IO
  if (global.io) {
    global.io.to(chatId).emit('receive-message', message);
  }
  
  res.status(httpStatus.CREATED).send(message);
});

const getMessages = catchAsync(async (req, res) => {
  const { chatId } = req.params;
  const { page, limit } = req.query;
  
  const messages = await messageService.getMessages(chatId, { page, limit });
  res.send(messages);
});

const markMessageAsRead = catchAsync(async (req, res) => {
  const { messageId } = req.params;
  const message = await messageService.markMessageAsRead(messageId, req.user.id);
  
  // Emit read receipt to sender
  if (global.io && message.sender) {
    global.io.to(`user-${message.sender._id}`).emit('message-status', {
      messageId: message._id,
      status: 'read',
      userId: req.user.id
    });
  }
  
  res.send(message);
});

const markAllMessagesAsRead = catchAsync(async (req, res) => {
  const { chatId } = req.params;
  await messageService.markAllMessagesAsRead(chatId, req.user.id);
  
  res.status(httpStatus.NO_CONTENT).send();
});

const deleteMessage = catchAsync(async (req, res) => {
  const { messageId } = req.params;
  const { deleteForEveryone } = req.body;
  
  const message = await messageService.deleteMessage(messageId, req.user.id, deleteForEveryone);
  res.send(message);
});

module.exports = {
  sendMessage,
  getMessages,
  markMessageAsRead,
  markAllMessagesAsRead,
  deleteMessage,
};