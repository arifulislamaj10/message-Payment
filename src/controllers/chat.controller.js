const httpStatus = require('http-status');
const catchAsync = require('../utils/catchAsync');
const { chatService } = require('../services');

const createChat = catchAsync(async (req, res) => {

  if (req.body.isGroup) {
    // Create group chat
  
    const chat = await chatService.createGroupChat(req.body, req.user.id);
    res.status(httpStatus.CREATED).send(chat);
  } else {
    // Create one-to-one chat
    const { userId } = req.body;
    const chat = await chatService.getOneToOneChat(req.user.id, userId);
    res.status(httpStatus.CREATED).send(chat);
  }
});

const getChats = catchAsync(async (req, res) => {
  const chats = await chatService.getUserChats(req.user.id);
  res.send(chats);
});

const getChatById = catchAsync(async (req, res) => {
  const chat = await chatService.getChatById(req.params.chatId);
  res.send(chat);
});

const addUserToGroup = catchAsync(async (req, res) => {
  const chat = await chatService.addUserToGroup(req.params.chatId, req.body.userId, req.user.id);
  res.send(chat);
});

const removeUserFromGroup = catchAsync(async (req, res) => {
  const chat = await chatService.removeUserFromGroup(req.params.chatId, req.body.userId, req.user.id);
  res.send(chat);
});

const leaveGroupChat = catchAsync(async (req, res) => {
  const chat = await chatService.leaveGroupChat(req.params.chatId, req.user.id);
  if (chat) {
    res.send(chat);
  } else {
    res.status(httpStatus.NO_CONTENT).send(); // Chat was deleted
  }
});

const deleteChat = catchAsync(async (req, res) => {
  await chatService.deleteChat(req.params.chatId, req.user.id);
  res.status(httpStatus.NO_CONTENT).send();
});

module.exports = {
  createChat,
  getChats,
  getChatById,
  addUserToGroup,
  removeUserFromGroup,
  leaveGroupChat,
  deleteChat,
};