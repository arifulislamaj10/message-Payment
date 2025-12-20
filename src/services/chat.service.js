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
    isGroup: false,
    participants: { $all: [userId1, userId2] },
    participants: { $size: 2 }
  }).populate('participants', 'id firstName lastName email image isOnline');

  if (!chat) {
    // Create a new one-to-one chat using the model's static method
    chat = await Chat.findOrCreateOneToOne(userId1, userId2);
  }

  await chat.populate('participants', 'id firstName lastName email image isOnline');
  await chat.populate('lastMessage', 'id content sender createdAt messageType readBy');
  return chat;
};

/**
 * Create a group chat
 * @param {Object} chatBody
 * @param {ObjectId} adminId
 * @returns {Promise<Chat>}
 */
const createGroupChat = async (chatBody, adminId) => {
  const { groupName, participants: userIds, groupImage, isPrivate } = chatBody;



  if (!groupName || !userIds) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Group name and participant IDs are required for group chat');
  }

  // Validate if users exist
  const existingUsers = await User.find({ _id: { $in: userIds }, isDeleted: false });
  if (existingUsers.length !== userIds.length) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Some users do not exist');
  }

  const chat = await Chat.createGroup(groupName, adminId, userIds, { groupImage, isPrivate });

  await chat.populate('participants', 'id firstName lastName email image isOnline');
  await chat.populate('lastMessage', 'id content sender createdAt messageType readBy');
  await chat.populate('creator', 'id firstName lastName email image');
  return chat;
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

  if (!chat.isGroup) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Cannot add user to one-to-one chat');
  }

  if (!chat.admins.map(admin => admin.toString()).includes(adminId.toString())) {
    throw new ApiError(httpStatus.UNAUTHORIZED, 'Only admin can add users to group');
  }

  // Check if user already exists in chat
  if (chat.participants.includes(userId)) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'User already in chat');
  }

  await chat.addParticipants([userId]);

  await chat.populate('participants', 'id firstName lastName email image isOnline');
  await chat.populate('lastMessage', 'id content sender createdAt messageType readBy');
  return chat;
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

  if (!chat.isGroup) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Cannot remove user from one-to-one chat');
  }

  // Only admin can remove users (or the user removing themselves?)
  if (!chat.admins.map(admin => admin.toString()).includes(removerId.toString())) {
    throw new ApiError(httpStatus.UNAUTHORIZED, 'Only admin can remove users from group');
  }

  await chat.removeParticipant(userIdToRemove);

  await chat.populate('participants', 'id firstName lastName email image isOnline');
  await chat.populate('lastMessage', 'id content sender createdAt messageType readBy');
  return chat;
};

/**
 * Get user's chats
 * @param {ObjectId} userId
 * @returns {Promise<Chat[]>}
 */
const getUserChats = async (userId) => {
  const chats = await Chat.find({
    participants: userId,
  })
    .populate('participants', 'id firstName lastName email image isOnline')
    .populate('lastMessage', 'id content sender createdAt messageType readBy')
    .sort({ updatedAt: -1 });

  // Populate creator field separately to avoid strictPopulate issues
  for (const chat of chats) {
    if (chat.creator) {
      await chat.populate('creator', 'id firstName lastName email image');
    }
  }

  return chats;
};

/**
 * Get chat by ID
 * @param {ObjectId} chatId
 * @returns {Promise<Chat>}
 */
const getChatById = async (chatId) => {
  let chat = await Chat.findById(chatId)
    .populate('participants', 'id firstName lastName email image isOnline')
    .populate('lastMessage', 'id content sender createdAt messageType readBy');

  if (!chat) {
    throw new ApiError(httpStatus.NOT_FOUND, 'Chat not found');
  }

  // Populate creator field separately to avoid strictPopulate issues
  if (chat.creator) {
    await chat.populate('creator', 'id firstName lastName email image');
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

  if (!chat.isGroup) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Cannot leave one-to-one chat');
  }

  // If the leaving user was an admin, remove them from admin list
  if (chat.admins && chat.admins.map(admin => admin.toString()).includes(userId.toString())) {
    if (chat.admins.length === 1 && chat.participants.length <= 2) {
      // If this is the only admin and chat will be empty or just have one other person, delete the chat
      await Chat.findByIdAndDelete(chatId);
      return null;
    } else {
      // Remove user from admin list
      chat.admins = chat.admins.filter(admin => admin.toString() !== userId.toString());
      // If no admins left, assign first participant as admin
      if (chat.admins.length === 0 && chat.participants.length > 1) {
        chat.admins = [chat.participants.find(p => p.toString() !== userId.toString())];
      }
    }
  }

  // Remove user from participants
  await chat.removeParticipant(userId);

  // If only one participant left, delete the chat
  if (chat.participants.length <= 1) {
    await Chat.findByIdAndDelete(chatId);
    return null;
  }

  // Save the updated chat
  await chat.save();

  await chat.populate('participants', 'id firstName lastName email image isOnline');
  await chat.populate('lastMessage', 'id content sender createdAt messageType readBy');
  return chat;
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
  if (chat.isGroup && !chat.admins.map(admin => admin.toString()).includes(deleterId.toString())) {
    throw new ApiError(httpStatus.UNAUTHORIZED, 'Only admin can delete group chat');
  } else if (!chat.isGroup) {
    // For one-to-one chat, check if deleter is part of the chat
    if (!chat.participants.map(u => u.toString()).includes(deleterId.toString())) {
      throw new ApiError(httpStatus.UNAUTHORIZED, 'You are not part of this chat');
    }
  }

  await Chat.findByIdAndDelete(chatId);

  // Also delete all messages in the chat
  await Message.deleteMany({ conversation: chatId });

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