/* Mongoose Schema & Plan Helpers for User Subscriptions (`subscriptions` collection) */
const mongoose = require('mongoose');

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_TRIAL_DAYS = 5;

const SUBSCRIPTION_PLANS = Object.freeze({
  'trial-5-day': {
    id: 'trial-5-day',
    label: '5-Day Free Trial',
    priceInr: 0,
    durationDays: 5
  },
  'pro-monthly': {
    id: 'pro-monthly',
    label: 'Monthly Pro',
    priceInr: 499,
    durationDays: 30
  },
  'pro-quarterly': {
    id: 'pro-quarterly',
    label: '3 Month Plan',
    priceInr: 1299,
    durationDays: 90
  },
  'pro-yearly': {
    id: 'pro-yearly',
    label: '1 Year Plan',
    priceInr: 3999,
    durationDays: 365
  },
  'lifetime-pc': {
    id: 'lifetime-pc',
    label: 'Lifetime Plan',
    priceInr: 7999,
    durationDays: null,
    comingSoon: true
  }
});

function computeSubscriptionTimestamps(planId = 'pro-monthly', startDate = new Date()) {
  const plan = SUBSCRIPTION_PLANS[planId] || SUBSCRIPTION_PLANS['pro-monthly'];
  const startedAt = new Date(startDate);
  const expiresAt = plan.durationDays
    ? new Date(startedAt.getTime() + plan.durationDays * DAY_MS)
    : null;

  return {
    plan,
    startedAt,
    expiresAt
  };
}

const subscriptionSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    email: { type: String, required: true, lowercase: true, trim: true, index: true },
    plan: {
      type: String,
      enum: ['trial-5-day', 'pro-monthly', 'pro-quarterly', 'pro-yearly', 'lifetime-pc'],
      required: true
    },
    planLabel: { type: String, required: true },
    priceInr: { type: Number, required: true, default: 0 },
    durationDays: { type: Number, default: null },
    startedAt: { type: Date, required: true, default: Date.now },
    expiresAt: { type: Date, default: null },
    status: {
      type: String,
      enum: ['trial', 'active', 'expired', 'cancelled'],
      required: true,
      default: 'active'
    },
    paymentProvider: {
      type: String,
      enum: ['free', 'razorpay', 'manual'],
      default: 'free'
    },
    paymentStatus: {
      type: String,
      enum: ['none', 'created', 'paid', 'failed'],
      default: 'none'
    },
    razorpayOrderId: { type: String, default: null, index: true },
    razorpayPaymentId: { type: String, default: null, index: true },
    razorpaySignature: { type: String, default: null }
  },
  {
    collection: 'subscriptions',
    timestamps: true
  }
);

const Subscription =
  mongoose.models.Subscription || mongoose.model('Subscription', subscriptionSchema);

module.exports = {
  Subscription,
  subscriptionSchema,
  SUBSCRIPTION_PLANS,
  DAY_MS,
  DEFAULT_TRIAL_DAYS,
  computeSubscriptionTimestamps
};
