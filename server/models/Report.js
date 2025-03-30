const mongoose = require('mongoose');

const reportSchema = new mongoose.Schema({
  url: {
    type: String,
    required: true,
    trim: true,
    lowercase: true
  },
  domain: {
    type: String,
    required: true,
    trim: true,
    lowercase: true
  },
  category: {
    type: String,
    required: true,
    enum: ['phishing', 'malware', 'scam', 'adult', 'other']
  },
  reporterExtensionId: {
    type: String,
    required: true
  },
  description: {
    type: String,
    trim: true
  },
  timestamp: {
    type: Date,
    default: Date.now
  }
});

// Create indexes for faster queries
reportSchema.index({ domain: 1 });
reportSchema.index({ url: 1 });

const Report = mongoose.model('Report', reportSchema);

module.exports = Report; 