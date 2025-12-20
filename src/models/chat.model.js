const mongoose = require('mongoose');
const { toJSON, paginate } = require('./plugins');

const conversationSchema = mongoose.Schema(
  {
    participants: {
      type: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
      }],
      validate: [
        {
          validator: function(arr) {
            if (this.isGroup === false || !this.isGroup) { // For one-to-one chats
              return arr && arr.length === 2; // Exactly 2 participants for one-to-one chat
            }
            return true; // Skip validation for group chats
          },
          message: 'One-to-one conversation must have exactly 2 participants'
        },
        {
          validator: function(arr) {
            if (this.isGroup === true) { // For group chats
              return arr && arr.length >= 2; // At least 2 participants for groups
            }
            return true; // Skip validation for one-to-one chats
          },
          message: 'Group conversation must have at least 2 participants'
        }
      ],
      required: true
    },
    isGroup: {
      type: Boolean,
      default: false, // Set to false for one-to-one chat
    },
    // Group-specific fields
    groupName: {
      type: String,
      trim: true,
      maxlength: 100,
      required: function() {
        return this.isGroup === true;
      }
    },
    groupImage: {
      type: String,
      trim: true
    },
    admins: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    }],
    creator: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    // For group privacy settings
    isPrivate: {
      type: Boolean,
      default: false
    },
    lastMessage: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Message',
    },
    lastMessageAt: {
      type: Date,
      default: Date.now,
    },
    // For one-to-one chat, we can store user-specific settings
    userSettings: [{
      user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
      },
      isMuted: {
        type: Boolean,
        default: false
      },
      isArchived: {
        type: Boolean,
        default: false
      },
      // Store user-specific last read message
      lastReadMessage: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Message'
      }
    }]
  },
  {
    timestamps: true,
  }
);

// add plugin that converts mongoose to json
conversationSchema.plugin(toJSON);
conversationSchema.plugin(paginate);

// Indexes for efficient querying
conversationSchema.index({ participants: 1 });
conversationSchema.index({ updatedAt: -1 });
conversationSchema.index({ participants: 1, updatedAt: -1 });
conversationSchema.index({ isGroup: 1 });
// Index to find conversations between two specific users (exactly 2 participants) - only for one-to-one chats
conversationSchema.index({
  "participants": 1,
  "isGroup": 1  // Only applies when isGroup is false
}, {
  unique: true,
  partialFilterExpression: {
    "isGroup": { $eq: false }
  }
});

// Static method to find or create a one-to-one conversation between two users
conversationSchema.statics.findOrCreateOneToOne = async function(user1Id, user2Id) {
  // Ensure consistent ordering to avoid duplicate conversations
  const participants = user1Id < user2Id ? [user1Id, user2Id] : [user2Id, user1Id];

  // Try to find existing conversation
  let conversation = await this.findOne({
    participants: { $size: 2 },
    participants: { $all: [user1Id, user2Id] },
    isGroup: false
  });

  // If not found, create a new one
  if (!conversation) {
    conversation = await this.create({
      participants,
      isGroup: false
    });
  }

  return conversation;
};

// Static method to create a group conversation
conversationSchema.statics.createGroup = async function(groupName, creatorId, participantIds, options = {}) {
  const participants = [...new Set([creatorId, ...participantIds])]; // Ensure creator is included and no duplicates

  const groupData = {
    groupName,
    participants,
    isGroup: true,
    creator: creatorId,
    admins: [creatorId], // Initially, creator is the admin
    ...options
  };

  const group = await this.create(groupData);
  return group;
};

// Instance method to add participants to a group
conversationSchema.methods.addParticipants = async function(userIds) {
  if (!this.isGroup) {
    throw new Error('Cannot add participants to a one-to-one conversation');
  }

  // Update participants array without duplicates
  this.participants = [...new Set([...this.participants, ...userIds])];
  await this.save();
  return this;
};

// Instance method to remove participants from a group
conversationSchema.methods.removeParticipant = async function(userId) {
  if (!this.isGroup) {
    throw new Error('Cannot remove participant from a one-to-one conversation');
  }

  this.participants = this.participants.filter(id => id.toString() !== userId.toString());
  if (this.admins) {
    this.admins = this.admins.filter(id => id.toString() !== userId.toString());
  }

  await this.save();
  return this;
};

// Instance method to check if a user is part of the conversation
conversationSchema.methods.hasParticipant = function(userId) {
  return this.participants.some(participant => participant.toString() === userId.toString());
};

const Chat = mongoose.model('Chat', conversationSchema);

module.exports = Chat;