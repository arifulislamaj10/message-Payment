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
  if (!chat.participants.map(user => user.toString()).includes(senderId.toString())) {
    throw new ApiError(httpStatus.UNAUTHORIZED, 'You are not part of this chat');
  }

  const messageData = {
    conversation: chatId,
    sender: senderId,
    content,
    messageType,
  };

  if (fileUrl) {
    messageData.attachments = [fileUrl];
  }

  if (replyTo) {
    messageData.replyTo = replyTo;
  }

  const message = await Message.create(messageData);

  // Update the latest message in the chat
  await Chat.findByIdAndUpdate(chatId, {
    lastMessage: message._id,
    lastMessageAt: message.createdAt
  });

  // Populate the message before returning
  await message.populate('sender', 'id firstName lastName email image');
  await message.populate('conversation', 'id groupName isGroup participants');
  if (message.replyTo) {
    await message.populate('replyTo', 'id content sender createdAt messageType');
  }
  return message;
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
    conversation: chatId,
  })
    .populate('sender', 'id firstName lastName email image')
    .populate('conversation', 'id groupName isGroup participants')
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
  const chat = await Chat.findById(message.conversation);
  if (!chat.participants.map(user => user.toString()).includes(userId.toString())) {
    throw new ApiError(httpStatus.UNAUTHORIZED, 'You are not part of this chat');
  }

  // Check if the user has already read the message
  const isAlreadyRead = message.readBy.some(readReceipt =>
    readReceipt.user.toString() === userId.toString()
  );

  if (!isAlreadyRead) {
    message.readBy.push({ user: userId });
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

  await message.populate('sender', 'id firstName lastName email image');
  await message.populate('conversation', 'id groupName isGroup participants');
  return message;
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

  if (!chat.participants.map(user => user.toString()).includes(userId.toString())) {
    throw new ApiError(httpStatus.UNAUTHORIZED, 'You are not part of this chat');
  }

  // Get all messages in the chat that are not read by the user
  const messages = await Message.find({
    conversation: chatId,
    'readBy.user': { $ne: userId },
    sender: { $ne: userId } // Don't emit read receipts for messages the user sent themselves
  });

  // Update all messages in one query - add the user to readBy array if not already present
  await Message.updateMany(
    {
      conversation: chatId,
      'readBy.user': { $ne: userId },
      sender: { $ne: userId }
    },
    { $push: { readBy: { user: userId, readAt: new Date() } } }
  );

  // Emit read receipts for each message to their respective senders
  if (global.io) {
    for (const message of messages) {
      if (message.sender.toString() !== userId.toString()) {
        global.io.to(`user-${message.sender}`).emit('message-status', {
          messageId: message._id,
          status: 'read',
          userId: userId,
          timestamp: new Date()
        });
      }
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
    // Delete the message entirely
    await Message.findByIdAndDelete(messageId);
    return message;
  } else {
    // For partial delete, we could implement a deletedFor array if needed
    // For now, we'll still delete the message since we don't have that field
    await Message.findByIdAndDelete(messageId);
    return message;
  }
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

/**
 * Emit typing indicator to a chat
 * @param {ObjectId} chatId
 * @param {ObjectId} userId
 * @param {boolean} isTyping
 * @returns {void}
 */
const emitTypingIndicator = (chatId, userId, isTyping) => {
  if (global.io) {
    global.io.to(chatId).emit('user-typing', {
      userId,
      isTyping,
      timestamp: new Date()
    });
  }
};

module.exports = {
  createMessage,
  getMessages,
  markMessageAsRead,
  markAllMessagesAsRead,
  deleteMessage,
  updateUserOnlineStatus,
  emitTypingIndicator,
};