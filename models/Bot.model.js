import mongoose from 'mongoose';

const botSchema = new mongoose.Schema({
    chatEpoch: { type: mongoose.Schema.Types.ObjectId, select: false },
    userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
    name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100
  },
  description: {
    type: String,
    default: '',
    trim: true,
    maxlength: 500
  },
  avatar: {
    type: String,
    default: '/character_1.webp',
  },
  instructions: {
    type: String,
    default: '',
    maxlength: 6000
  },
  enabledTools:{
    webSearch:{type: Boolean, default: true},
    browser:{type: Boolean, default: false},
    apiRequest:{type: Boolean, default: false},
    reportGeneration:{type: Boolean, default: true},
    imageGeneration:{type: Boolean, default: false},
  }
}, {timestamps: true});

botSchema.index({userId: 1, createdAt: -1}); // Index for sorting by creation date


const Bot = mongoose.model('Bot', botSchema);
export default Bot;