/* Mongoose Schema for Login Attempts & Session Logs (`logins` collection) */
const mongoose = require('mongoose');

const loginSchema = new mongoose.Schema(
  {
    userId: { type: String, default: null, index: true },
    email: { type: String, required: true, lowercase: true, trim: true, index: true },
    emailProvider: { type: String, default: 'other' },
    status: { type: String, enum: ['success', 'failed'], required: true },
    reason: { type: String, default: null },
    ip: { type: String, default: null },
    userAgent: { type: String, default: null },
    tokenIssuedAt: { type: Date, default: null },
    tokenExpiresAt: { type: Date, default: null },
    loggedInAt: { type: Date, default: Date.now, index: true }
  },
  {
    collection: 'logins',
    timestamps: true
  }
);

const Login = mongoose.models.Login || mongoose.model('Login', loginSchema);

module.exports = { Login, loginSchema };
