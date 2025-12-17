const httpStatus = require('http-status');
const { Message, Chat, User } = require('../models');
const ApiError = require('../utils/ApiError');

/**
 * Create a new message
 * @param {ObjectId} chatId
 * @param {ObjectId} senderId
 * @param {string} content
 * @param {string} messageType
 * @param {string} fileUrl
 * @param {string} fileName
 * @param {number} fileSize
 * @param {ObjectId} replyTo
 * @returns {Promise<Message>}
 */
const createMessage = async (chatId, senderId, content, messageType = 'text', fileUrl = null, fileName = null, fileSize = null, replyTo = null) => {
  const chat = await Chat.findById(chatId);
  if (!chat) {
    throw new ApiError(httpStatus.NOT_FOUND, 'Chat not found');
  }

  // Check if sender is part of the chat
  if (!chat.users.map(user => user.toString()).includes(senderId.toString())) {
    throw new ApiError(httpStatus.UNAUTHORIZED, 'You are not part of this chat');
  }

  const message = await Message.create({
    sender: senderId,
    content,
    chat: chatId,
    messageType,
    fileUrl,
    fileName,
    fileSize,
    replyTo,
  });

  // Update the latest message in the chat
  await Chat.findByIdAndUpdate(chatId, { latestMessage: message._id });

  // Populate the message before returning
  return await Message.findById(message._id)
    .populate('sender', 'id firstName lastName email image')
    .populate('chat', 'id chatName isGroupChat')
    .populate('replyTo', 'id content sender createdAt messageType');
};

/**
 * Get messages in a chat
 * @param {ObjectId} chatId
 * @param {Object} options - Query options
 * @param {number} [options.limit] - Maximum number of results per page
 * @param {number} [options.page] - Page number
 * @returns {Promise<QueryResult>}
 */
const getMessages = async (chatId, options = {}) => {
  const { limit = 50, page = 1 } = options;
  const skip = (page - 1) * limit;

  // Check if user has access to the chat
  const chat = await Chat.findById(chatId);
  if (!chat) {
    throw new ApiError(httpStatus.NOT_FOUND, 'Chat not found');
  }

  const messages = await Message.find({ 
    chat: chatId, 
    isDeleted: false 
  })
    .populate('sender', 'id firstName lastName email image')
    .populate('chat', 'id chatName isGroupChat')
    .populate('replyTo', 'id content sender createdAt messageType')
    .sort({ createdAt: -1 }) // Most recent first
    .skip(skip)
    .limit(parseInt(limit));

  return messages.reverse(); // Return in chronological order (oldest first)
};

/**
 * Mark message as read by a user
 * @param {ObjectId} messageId
 * @param {ObjectId} userId
 * @returns {Promise<Message>}
 */
const markMessageAsRead = async (messageId, userId) => {
  const message = await Message.findById(messageId);
  if (!message) {
    throw new ApiError(httpStatus.NOT_FOUND, 'Message not found');
  }

  // Check if user is part of the chat
  const chat = await Chat.findById(message.chat);
  if (!chat.users.map(user => user.toString()).includes(userId.toString())) {
    throw new ApiError(httpStatus.UNAUTHORIZED, 'You are not part of this chat');
  }

  if (!message.readBy.includes(userId)) {
    message.readBy.push(userId);
    await message.save();

    // Emit read receipt to sender via socket if available
    if (global.io && message.sender.toString() !== userId.toString()) {
      global.io.to(`user-${message.sender}`).emit('message-status', {
        messageId: message._id,
        status: 'read',
        userId: userId,
        timestamp: new Date()
      });
    }
  }

  return message
    .populate('sender', 'id firstName lastName email image')
    .populate('chat', 'id chatName isGroupChat');
};

/**
 * Mark all messages in a chat as read by a user
 * @param {ObjectId} chatId
 * @param {ObjectId} userId
 * @returns {Promise<void>}
 */
const markAllMessagesAsRead = async (chatId, userId) => {
  // Check if user is part of the chat
  const chat = await Chat.findById(chatId);
  if (!chat) {
    throw new ApiError(httpStatus.NOT_FOUND, 'Chat not found');
  }

  if (!chat.users.map(user => user.toString()).includes(userId.toString())) {
    throw new ApiError(httpStatus.UNAUTHORIZED, 'You are not part of this chat');
  }

  // Get all messages in the chat that are not read by the user
  const messages = await Message.find({
    chat: chatId,
    'readBy': { $ne: userId },
    sender: { $ne: userId } // Don't emit read receipts for messages the user sent themselves
  });

  // Update all messages in one query
  await Message.updateMany(
    {
      chat: chatId,
      'readBy': { $ne: userId } // Only update messages not yet read by the user
    },
    { $addToSet: { readBy: userId } }
  );

  // Emit read receipts for each message to their respective senders
  if (global.io) {
    for (const message of messages) {
      global.io.to(`user-${message.sender}`).emit('message-status', {
        messageId: message._id,
        status: 'read',
        userId: userId,
        timestamp: new Date()
      });
    }
  }
};

/**
 * Delete a message for a specific user
 * @param {ObjectId} messageId
 * @param {ObjectId} userId
 * @param {boolean} deleteForEveryone
 * @returns {Promise<Message>}
 */
const deleteMessage = async (messageId, userId, deleteForEveryone = false) => {
  const message = await Message.findById(messageId);
  if (!message) {
    throw new ApiError(httpStatus.NOT_FOUND, 'Message not found');
  }

  // Check if user is the sender or has permission
  if (message.sender.toString() !== userId.toString()) {
    throw new ApiError(httpStatus.UNAUTHORIZED, 'You can only delete your own messages');
  }

  if (deleteForEveryone) {
    // For now, we'll just mark as deleted, but we could remove entirely
    await Message.findByIdAndUpdate(messageId, { isDeleted: true });
  } else {
    // Add the user to deletedFor array
    message.deletedFor.push(userId);
    await message.save();
  }

  return message;
};

/**
 * Update user online status
 * @param {ObjectId} userId
 * @param {boolean} isOnline
 * @returns {Promise<User>}
 */
const updateUserOnlineStatus = async (userId, isOnline) => {
  const user = await User.findByIdAndUpdate(
    userId,
    { isOnline },
    { new: true }
  );

  if (!user) {
    throw new ApiError(httpStatus.NOT_FOUND, 'User not found');
  }

  return user;
};

module.exports = {
  createMessage,
  getMessages,
  markMessageAsRead,
  markAllMessagesAsRead,
  deleteMessage,
  updateUserOnlineStatus,
};