const mongoose = require('mongoose');
const { Message, Chat } = require("../models");

// Full Socket.IO setup WITHOUT authentication - One-to-One Chat
const socketIO = (io) => {
  io.on("connection", (socket) => {
    console.log("New socket connected:", socket.id);

    // ============================================
    // SEND MESSAGE - Direct user-to-user messaging
    // ============================================
    socket.on("sendMessage", async (data, callback) => {
      try {
        const { recipientId, content, attachments = [], messageType, conversationId, userId } = data;
        console.log(data);
        if (!recipientId || !userId) {
          return callback?.({ success: false, error: "recipientId and userId are required" });
        }

        socket.userId = userId; // Set userId from the message data
        socket.join(userId); // Join a room named by the user ID
        console.log(userId,"user id");
        let convId = conversationId;

        // If conversationId is provided, validate that it's a valid ObjectId
        if (convId) {
          // Check if convId is a valid ObjectId
          if (!mongoose.Types.ObjectId.isValid(convId)) {
            return callback?.({ success: false, error: "Invalid conversation ID format" });
          }

          // Verify that the user is a participant in this conversation
          const existingConversation = await Chat.findOne({
            _id: convId,
            participants: userId
          });

          if (!existingConversation) {
            return callback?.({ success: false, error: "Conversation not found or user not authorized" });
          }
        } else {
          // If no conversation ID is provided, try to find an existing conversation between the users
          const existingConversation = await Chat.findOne({
            participants: { $all: [userId, recipientId] },
            participants: { $size: 2 } // Ensure exactly 2 participants
          });

          if (existingConversation) {
            convId = existingConversation._id;
          } else {
            // Create a new conversation
            const newConversation = await Chat.create({
              participants: [userId, recipientId],
              isGroup: false
            });
            convId = newConversation._id;
          }
        }

        if (!content && (!attachments || attachments.length === 0)) {
          return callback?.({ success: false, error: "Message content or attachments are required" });
        }

        // Validate content length
        if (content && content.length > 10000) { // 10KB limit for content
          return callback?.({ success: false, error: "Message content too long" });
        }

        // Validate attachment count
        if (attachments.length > 10) {
          return callback?.({ success: false, error: "Too many attachments" });
        }

        // Determine message type with validation
        let finalType = messageType || "text";
        const validTypes = ['text', 'image', 'document', 'audio', 'video'];

        if (messageType && !validTypes.includes(messageType)) {
          return callback?.({ success: false, error: "Invalid message type" });
        }

        if (!messageType && attachments?.length > 0) {
          const file = attachments[0].toLowerCase();
          if (/\.(jpg|jpeg|png|gif|webp)$/i.test(file)) finalType = "image";
          else if (/\.(mp4|mov|avi|mkv|webm)$/i.test(file)) finalType = "video";
          else if (/\.(mp3|wav|ogg|m4a)$/i.test(file)) finalType = "audio";
          else finalType = "document";
        }

        // Save message to database
        const message = await Message.create({
          conversation: convId,
          sender: userId,
          recipient: recipientId,
          content: content || "",
          attachments: Array.isArray(attachments) ? attachments : [],
          messageType: finalType,
        });

        // Update conversation's last message
        await Chat.findByIdAndUpdate(convId, {
          lastMessage: message._id,
          lastMessageAt: Date.now(),
        });

        // Populate sender info for the message
        const populatedMessage = await Message.findById(message._id)
          .populate("sender", "fullName email image")
          .lean();

        // Send message to the recipient (using their user ID as room name)
        socket.to(recipientId).emit("newMessage", populatedMessage);
        // Also emit to sender so they see their sent message
        socket.emit("newMessage", populatedMessage);

        // Send success response to the sender
        callback?.({ success: true, data: populatedMessage });
        console.log(`Message sent from ${userId} to ${recipientId}`);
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
        const { messageIds, userId } = data;

        if (!messageIds || !Array.isArray(messageIds) || messageIds.length === 0 || !userId) {
          return callback?.({ success: false, error: "Valid message IDs array and your userId are required" });
        }

        socket.userId = userId; // Set userId from the message data
        socket.join(userId); // Join a room named by the user ID

        // Update messages as read for this user
        await Message.updateMany(
          {
            _id: { $in: messageIds },
            recipient: userId // Only mark messages intended for this user as read
          },
          {
            isRead: true,
            readAt: new Date()
          }
        );

        callback?.({ success: true, message: "Messages marked as read" });

        // Optionally notify sender that messages were read
        // You can emit an event to inform the sender that their messages were read
      } catch (err) {
        console.error("Mark message as read error:", err);
        callback?.({ success: false, error: err.message });
      }
    });

    // ============================================
    // GET ONLINE USERS
    // ============================================
    socket.on("getOnlineUsers", (callback) => {
      // Get all connected sockets and their user info
      const onlineUsers = [];
      for (let [id, socket] of io.sockets.sockets) {
        if (socket.userId) {
          onlineUsers.push({
            userId: socket.userId,
          });
        }
      }
      callback?.(onlineUsers);
    });

    // ============================================
    // TYPING INDICATOR
    // ============================================
    socket.on("typing", (data) => {
      const { recipientId, userId } = data;

      if (!userId || !recipientId) {
        return;
      }

      socket.userId = userId; // Set userId from the message data
      socket.join(userId); // Join a room named by the user ID

      if (recipientId && userId) {
        // Emit typing indicator to recipient only
        socket.to(recipientId).emit("userTyping", {
          userId: userId,
          recipientId,
        });
      }
    });

    socket.on("stopTyping", (data) => {
      const { recipientId, userId } = data;

      if (!userId || !recipientId) {
        return;
      }

      socket.userId = userId; // Set userId from the message data
      socket.join(userId); // Join a room named by the user ID

      if (recipientId && userId) {
        // Emit stop typing indicator to recipient only
        socket.to(recipientId).emit("userStopTyping", {
          userId: userId,
          recipientId,
        });
      }
    });

    // ============================================
    // DISCONNECT
    // ============================================
    socket.on("disconnect", (reason) => {
      console.log(`User disconnected: ${socket.userId} - Socket: ${socket.id} - Reason: ${reason}`);

      // Optionally emit an event to notify other users that this user went offline
      // This could be useful to update online status in real-time
    });
  });
};

module.exports = socketIO;