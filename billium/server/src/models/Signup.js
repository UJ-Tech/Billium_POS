/* Mongoose Schema for User Signup & Account State (`signups` collection) */
const mongoose = require('mongoose');

const emailProviderSchema = new mongoose.Schema(
  {
    id: { type: String, default: 'other' },
    label: { type: String, default: 'Custom Domain' },
    domain: { type: String, default: '' },
    known: { type: Boolean, default: false }
  },
  { _id: false }
);

const resetTokenSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true },
    createdAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true }
  },
  { _id: false }
);

const signupSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    emailProvider: { type: emailProviderSchema, default: null },
    role: { type: String, enum: ['cashier', 'manager', 'kitchen'], default: 'cashier' },
    passwordHash: { type: String, required: true },
    tokenVersion: { type: Number, default: 0 },
    activeSessionId: { type: String, default: null },
    signupAt: { type: Date, default: Date.now },
    lastLoginAt: { type: Date, default: null },
    passwordChangedAt: { type: Date, default: null },
    reset: { type: resetTokenSchema, default: null },

    // Trial & active subscription tracking
    trialStartAt: { type: Date, default: Date.now },
    trialExpiresAt: { type: Date, default: null },
    subscriptionStatus: {
      type: String,
      enum: ['trial', 'active', 'expired', 'cancelled'],
      default: 'trial'
    },
    subscriptionPlan: {
      type: String,
      enum: ['trial-5-day', 'pro-monthly', 'pro-quarterly', 'pro-yearly', 'lifetime-pc'],
      default: 'trial-5-day'
    },
    subscribedAt: { type: Date, default: null },
    subscriptionExpiresAt: { type: Date, default: null }
  },
  {
    collection: 'signups',
    timestamps: true
  }
);

const Signup = mongoose.models.Signup || mongoose.model('Signup', signupSchema);

module.exports = { Signup, signupSchema };
