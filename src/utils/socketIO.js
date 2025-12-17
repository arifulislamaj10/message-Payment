const mongoose = require('mongoose');
const logger = require("../config/logger");
const { Message, Chat, User } = require("../models");
const socketAuth = require("../middlewares/socketAuth");

// Full Socket.IO setup for Real-time Messaging with Chat model
const socketIO = (io) => {

  // Apply authentication middleware to all connections
  io.use(socketAuth);


  io.on("connection", (socket) => {
    console.log("New socket connected:", socket.id);
    console.log("Authenticated user:", socket.user._id);

    // Update user's online status when connected
    User.findByIdAndUpdate(socket.user._id, { isOnline: true }).catch(console.error);
    socket.broadcast.emit("user-online", { userId: socket.user._id });

    // Join user's personal room for direct notifications
    socket.join(socket.user._id.toString());

    // ============================================
    // JOIN CHAT ROOM
    // ============================================
    socket.on("join-chat", async ({chatId}, callback) => {
      try {
        if (!chatId) {
          return callback?.({ success: false, error: "chatId is required" });
        }

        // Verify user is part of the chat
        const chat = await Chat.findById(chatId);
        if (!chat) {
          return callback?.({ success: false, error: "Chat not found" });
        }

        // Check if the authenticated user is part of this chat
        const userInChat = chat.users
          ? chat.users.map(user => user.toString()).includes(socket.user._id.toString())
          : chat.participants && chat.participants.map(p => p.toString()).includes(socket.user._id.toString());

        if (!userInChat) {
          return callback?.({ success: false, error: "User not authorized to join chat" });
        }

        socket.join(chatId);
        console.log(`Socket ${socket.id} joined chat ${chatId}`);
        callback?.({ success: true, message: "Joined chat successfully" });
      } catch (err) {
        console.error("Join chat error:", err);
        callback?.({ success: false, error: err.message });
      }
    });

    // ============================================
    // LEAVE CHAT ROOM
    // ============================================
    socket.on("leave-chat", (chatId, callback) => {
      try {
        if (!chatId) {
          return callback?.({ success: false, error: "chatId is required" });
        }

        // You could also verify that the user is part of the chat before allowing them to leave
        socket.leave(chatId);
        console.log(`Socket ${socket.id} left chat ${chatId}`);
        callback?.({ success: true, message: "Left chat successfully" });
      } catch (err) {
        console.error("Leave chat error:", err);
        callback?.({ success: false, error: err.message });
      }
    });

    // ============================================
    // SEND MESSAGE - For existing chat rooms
    // ============================================
    socket.on("sendMessage", async (data, callback) => {
      try {
        const { chatId, content, messageType, fileUrl, fileName, fileSize, replyTo } = data;

        if (!chatId) {
          return callback?.({ success: false, error: "chatId is required" });
        }

        if (!content && !fileUrl) {
          return callback?.({ success: false, error: "Content or fileUrl required" });
        }

        // Verify user is part of the chat
        const chat = await Chat.findById(chatId);
        if (!chat) {
          return callback?.({ success: false, error: "Chat not found" });
        }

        // Check if the authenticated user is part of this chat
        const userInChat = chat.users
          ? chat.users.map(user => user.toString()).includes(socket.user._id.toString())
          : chat.participants && chat.participants.map(p => p.toString()).includes(socket.user._id.toString());

        if (!userInChat) {
          return callback?.({ success: false, error: "User not authorized for this chat" });
        }

        // Determine message type if not specified
        let finalType = messageType || "text";
        if (!messageType && fileUrl) {
          if (/\.(jpg|jpeg|png|gif|webp)$/i.test(fileUrl)) finalType = "image";
          else if (/\.(mp4|mov|avi|mkv|webm)$/i.test(fileUrl)) finalType = "video";
          else if (/\.(mp3|wav|ogg|m4a)$/i.test(fileUrl)) finalType = "audio";
          else finalType = "document";
        }

        // Save message to database using the authenticated user as sender
        const message = await Message.create({
          sender: socket.user._id,
          content: content || "",
          chat: chatId,
          messageType: finalType,
          fileUrl,
          fileName,
          fileSize,
          replyTo,
        });

        // Update chat's last message
        await Chat.findByIdAndUpdate(chatId, {
          latestMessage: message._id
        });

        // Populate the message before sending
        const populatedMessage = await Message.findById(message._id)
          .populate("sender", "firstName lastName email image")
          .populate("chat", "chatName isGroupChat")
          .populate("replyTo", "content sender createdAt messageType")
          .lean();

        // Broadcast to all users in the chat room (except sender)
        socket.to(chatId).emit("rnewMesage", populatedMessage);
        // Also send to sender as confirmation
        socket.emit("enewMesage", populatedMessage);

        console.log(`Message sent to chat ${chatId} by user ${socket.user._id}`);
        callback?.({ success: true, data: populatedMessage });
      } catch (err) {
        console.error("Send message error:", err);
        callback?.({ success: false, error: err.message || "Internal server error" });
      }
    });

    // ============================================
    // MARK MESSAGE AS READ
    // ============================================
    socket.on("markMessageAsRead", async (data, callback) => {
      try {
        const { messageId } = data;

        if (!messageId) {
          return callback?.({ success: false, error: "messageId is required" });
        }

        // Find the message
        const message = await Message.findById(messageId);
        if (!message) {
          return callback?.({ success: false, error: "Message not found" });
        }

        // Check if user is part of the chat
        const chat = await Chat.findById(message.chat);
        if (!chat) {
          return callback?.({ success: false, error: "Chat not found" });
        }

        // Check if the authenticated user is part of this chat
        const userInChat = chat.users
          ? chat.users.map(user => user.toString()).includes(socket.user._id.toString())
          : chat.participants && chat.participants.map(p => p.toString()).includes(socket.user._id.toString());

        if (!userInChat) {
          return callback?.({ success: false, error: "User not authorized to read this message" });
        }

        // Add user to readBy array if not already there
        const userIdStr = socket.user._id.toString();
        if (!message.readBy.includes(userIdStr)) {
          message.readBy.push(userIdStr);
          await message.save();

          // Notify sender that message was read
          if (message.sender.toString() !== userIdStr) {
            io.to(`user-${message.sender}`).emit('message-status', {
              messageId: message._id,
              status: 'read',
              userId: socket.user._id,
              timestamp: new Date()
            });
          }
        }

        callback?.({ success: true, message: "Message marked as read" });
      } catch (err) {
        console.error("Mark message as read error:", err);
        callback?.({ success: false, error: err.message });
      }
    });

    // ============================================
    // TYPING INDICATOR
    // ============================================
    socket.on("typing", (data) => {
      const { chatId } = data;

      if (chatId) {
        // Notify others in the chat that this authenticated user is typing
        socket.to(chatId).emit("user-typing", {
          userId: socket.user._id,
          firstName: socket.user.firstName,
          lastName: socket.user.lastName,
          isTyping: true
        });
      }
    });

    socket.on("stop-typing", (data) => {
      const { chatId } = data;

      if (chatId) {
        // Notify others in the chat that this authenticated user stopped typing
        socket.to(chatId).emit("user-typing", {
          userId: socket.user._id,
          firstName: socket.user.firstName,
          lastName: socket.user.lastName,
          isTyping: false
        });
      }
    });

    // ============================================
    // DISCONNECT
    // ============================================
    socket.on("disconnect", async (reason) => {
      console.log(`Socket disconnected: ${socket.id} - Reason: ${reason}`);

      // Update user's online status when disconnected
      try {
        await User.findByIdAndUpdate(socket.user._id, { isOnline: false });
        socket.broadcast.emit("user-offline", { userId: socket.user._id });
      } catch (err) {
        console.error("Error updating user offline status:", err);
      }
    });
  });
};

module.exports = socketIO;