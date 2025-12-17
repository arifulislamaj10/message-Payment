const httpStatus = require('http-status');
const { Chat, Message, User } = require('../models');
const ApiError = require('../utils/ApiError');

/**
 * Create or get a one-on-one chat between two users
 * @param {ObjectId} userId1
 * @param {ObjectId} userId2
 * @returns {Promise<Chat>}
 */
const getOneToOneChat = async (userId1, userId2) => {
  // Check if a chat already exists between these two users
  let chat = await Chat.findOne({
    isGroupChat: false,
    users: { $all: [userId1, userId2] },
    isDeleted: false
  }).populate('users', 'id firstName lastName email image isOnline');

  if (!chat) {
    // Create a new one-to-one chat
    const users = [userId1, userId2];
    chat = await Chat.create({
      chatName: 'One-to-One Chat',
      isGroupChat: false,
      users,
    });
  }

  return chat.populate('latestMessage', 'id content sender createdAt messageType readBy');
};

/**
 * Create a group chat
 * @param {Object} chatBody
 * @param {ObjectId} adminId
 * @returns {Promise<Chat>}
 */
const createGroupChat = async (chatBody, adminId) => {
  const { chatName, userIds } = chatBody;

  if (!chatName || !userIds) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Chat name and user IDs are required for group chat');
  }

  // Validate if users exist
  const existingUsers = await User.find({ _id: { $in: userIds }, isDeleted: false });
  if (existingUsers.length !== userIds.length) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Some users do not exist');
  }

  const chat = await Chat.create({
    chatName,
    isGroupChat: true,
    users: [...userIds, adminId], // Include admin in the chat
    groupAdmin: adminId,
  });

  return chat.populate('users', 'id firstName lastName email image isOnline')
    .populate('latestMessage', 'id content sender createdAt messageType readBy')
    .populate('groupAdmin', 'id firstName lastName email image');
};

/**
 * Add user to group chat
 * @param {ObjectId} chatId
 * @param {ObjectId} userId
 * @param {ObjectId} adminId
 * @returns {Promise<Chat>}
 */
const addUserToGroup = async (chatId, userId, adminId) => {
  const chat = await Chat.findById(chatId);
  if (!chat) {
    throw new ApiError(httpStatus.NOT_FOUND, 'Chat not found');
  }

  if (!chat.isGroupChat) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Cannot add user to one-to-one chat');
  }

  if (chat.groupAdmin.toString() !== adminId.toString()) {
    throw new ApiError(httpStatus.UNAUTHORIZED, 'Only admin can add users to group');
  }

  // Check if user already exists in chat
  if (chat.users.includes(userId)) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'User already in chat');
  }

  chat.users.push(userId);
  await chat.save();

  return chat.populate('users', 'id firstName lastName email image isOnline')
    .populate('latestMessage', 'id content sender createdAt messageType readBy');
};

/**
 * Remove user from group chat
 * @param {ObjectId} chatId
 * @param {ObjectId} userIdToRemove
 * @param {ObjectId} removerId
 * @returns {Promise<Chat>}
 */
const removeUserFromGroup = async (chatId, userIdToRemove, removerId) => {
  const chat = await Chat.findById(chatId);
  if (!chat) {
    throw new ApiError(httpStatus.NOT_FOUND, 'Chat not found');
  }

  if (!chat.isGroupChat) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Cannot remove user from one-to-one chat');
  }

  // Only admin can remove users (or the user removing themselves?)
  if (chat.groupAdmin.toString() !== removerId.toString()) {
    throw new ApiError(httpStatus.UNAUTHORIZED, 'Only admin can remove users from group');
  }

  chat.users = chat.users.filter(user => user.toString() !== userIdToRemove.toString());
  await chat.save();

  return chat.populate('users', 'id firstName lastName email image isOnline')
    .populate('latestMessage', 'id content sender createdAt messageType readBy');
};

/**
 * Get user's chats
 * @param {ObjectId} userId
 * @returns {Promise<Chat[]>}
 */
const getUserChats = async (userId) => {
  const chats = await Chat.find({
    users: userId,
    isDeleted: false,
  })
    .populate('users', 'id firstName lastName email image isOnline')
    .populate('groupAdmin', 'id firstName lastName email image')
    .populate('latestMessage', 'id content sender createdAt messageType readBy')
    .sort({ updatedAt: -1 });

  return chats;
};

/**
 * Get chat by ID
 * @param {ObjectId} chatId
 * @returns {Promise<Chat>}
 */
const getChatById = async (chatId) => {
  const chat = await Chat.findById(chatId)
    .populate('users', 'id firstName lastName email image isOnline')
    .populate('groupAdmin', 'id firstName lastName email image')
    .populate('latestMessage', 'id content sender createdAt messageType readBy');

  if (!chat) {
    throw new ApiError(httpStatus.NOT_FOUND, 'Chat not found');
  }

  return chat;
};

/**
 * Leave a group chat
 * @param {ObjectId} chatId
 * @param {ObjectId} userId
 * @returns {Promise<Chat>}
 */
const leaveGroupChat = async (chatId, userId) => {
  const chat = await Chat.findById(chatId);
  if (!chat) {
    throw new ApiError(httpStatus.NOT_FOUND, 'Chat not found');
  }

  if (!chat.isGroupChat) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Cannot leave one-to-one chat');
  }

  chat.users = chat.users.filter(user => user.toString() !== userId.toString());
  
  // If the leaving user was the admin, assign a new admin or delete the chat
  if (chat.groupAdmin.toString() === userId.toString()) {
    if (chat.users.length > 0) {
      chat.groupAdmin = chat.users[0]; // Assign first user as new admin
    } else {
      await Chat.findByIdAndUpdate(chatId, { isDeleted: true }); // Delete empty chat
      return null;
    }
  }
  
  await chat.save();

  return chat.populate('users', 'id firstName lastName email image isOnline')
    .populate('latestMessage', 'id content sender createdAt messageType readBy');
};

/**
 * Delete a chat
 * @param {ObjectId} chatId
 * @param {ObjectId} deleterId
 * @returns {Promise<Chat>}
 */
const deleteChat = async (chatId, deleterId) => {
  const chat = await Chat.findById(chatId);

  if (!chat) {
    throw new ApiError(httpStatus.NOT_FOUND, 'Chat not found');
  }

  // For one-to-one chat, both users can delete
  // For group chat, only admin can delete
  if (chat.isGroupChat && chat.groupAdmin.toString() !== deleterId.toString()) {
    throw new ApiError(httpStatus.UNAUTHORIZED, 'Only admin can delete group chat');
  } else if (!chat.isGroupChat) {
    // For one-to-one chat, check if deleter is part of the chat
    if (!chat.users.map(u => u.toString()).includes(deleterId.toString())) {
      throw new ApiError(httpStatus.UNAUTHORIZED, 'You are not part of this chat');
    }
  }

  await Chat.findByIdAndUpdate(chatId, { isDeleted: true });
  
  // Also mark all messages in the chat as deleted
  await Message.updateMany({ chat: chatId }, { isDeleted: true });

  return chat;
};

module.exports = {
  getOneToOneChat,
  createGroupChat,
  addUserToGroup,
  removeUserFromGroup,
  getUserChats,
  getChatById,
  leaveGroupChat,
  deleteChat,
};