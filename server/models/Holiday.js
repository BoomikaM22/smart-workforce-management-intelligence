const mongoose = require('mongoose');

const HolidaySchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  date: {
    type: String, // 'YYYY-MM-DD'
    required: true,
    unique: true,
    index: true
  },
  year: {
    type: Number,
    required: true,
    index: true
  },
  isMandatory: {
    type: Boolean,
    default: true
  },
  description: {
    type: String,
    trim: true
  },
  active: {
    type: Boolean,
    default: true
  }
}, { timestamps: true });

module.exports = mongoose.model('Holiday', HolidaySchema);

