const mongoose = require('mongoose');
const { toJSON, paginate } = require('./plugins');

const messageSchema = mongoose.Schema(
  {
    conversation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Chat',
      required: true,
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    // For one-to-one chats, this specifies the other participant
    // For group chats, this field might not be used as the conversation field indicates the group
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    content: {
      type: String,
      trim: true,
      maxlength: 10000, // 10KB limit for content
    },
    attachments: [
      {
        type: String, // URL or path to the attachment
        trim: true,
      },
    ],
    messageType: {
      type: String,
      enum: ['text', 'image', 'document', 'audio', 'video'],
      default: 'text',
    },
    isRead: {
      type: Boolean,
      default: false,
    },
    readAt: {
      type: Date, // When the message was read by the recipient
    },
    delivered: {
      type: Boolean,
      default: false, // Whether the message was delivered to the recipient
    },
    replyTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Message', // Reference to another message that this message is replying to
    },
  },
  {
    timestamps: true,
  }
);

// add plugin that converts mongoose to json
messageSchema.plugin(toJSON);
messageSchema.plugin(paginate);

// Indexes
messageSchema.index({ conversation: 1 });
messageSchema.index({ sender: 1 });
// messageSchema.index({ recipient: 1 });
// messageSchema.index({ createdAt: -1 });
// messageSchema.index({ conversation: 1, createdAt: 1 });
// messageSchema.index({ isRead: 1 });
// messageSchema.index({ sender: 1, isRead: 1 });

const Message = mongoose.model('Message', messageSchema);

module.exports = Message;