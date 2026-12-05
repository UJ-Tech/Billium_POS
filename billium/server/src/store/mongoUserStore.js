/* MongoDB-backed User, Login, and Subscription store using Mongoose schemas.
   Exposes the same interface as UserStore so authService and requireAuth work identically. */
const crypto = require('crypto');
const { Signup, Login, Subscription } = require('../models');

function toPlainUser(doc) {
  if (!doc) return null;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {
    id: obj.id,
    name: obj.name,
    email: obj.email,
    emailProvider: obj.emailProvider || null,
    role: obj.role || 'cashier',
    passwordHash: obj.passwordHash,
    tokenVersion: Number(obj.tokenVersion || 0),
    activeSessionId: obj.activeSessionId || null,
    signupAt: obj.signupAt ? new Date(obj.signupAt).toISOString() : null,
    createdAt: obj.createdAt ? new Date(obj.createdAt).toISOString() : null,
    updatedAt: obj.updatedAt ? new Date(obj.updatedAt).toISOString() : null,
    lastLoginAt: obj.lastLoginAt ? new Date(obj.lastLoginAt).toISOString() : null,
    passwordChangedAt: obj.passwordChangedAt ? new Date(obj.passwordChangedAt).toISOString() : null,
    reset: obj.reset
      ? {
          tokenHash: obj.reset.tokenHash,
          createdAt: new Date(obj.reset.createdAt).toISOString(),
          expiresAt: new Date(obj.reset.expiresAt).toISOString()
        }
      : null,
    trialStartAt: obj.trialStartAt ? new Date(obj.trialStartAt).toISOString() : null,
    trialExpiresAt: obj.trialExpiresAt ? new Date(obj.trialExpiresAt).toISOString() : null,
    subscriptionStatus: obj.subscriptionStatus || 'trial',
    subscriptionPlan: obj.subscriptionPlan || 'trial-5-day',
    subscribedAt: obj.subscribedAt ? new Date(obj.subscribedAt).toISOString() : null,
    subscriptionExpiresAt: obj.subscriptionExpiresAt
      ? new Date(obj.subscriptionExpiresAt).toISOString()
      : null
  };
}

class MongoUserStore {
  async init() {
    return this;
  }

  async findByEmail(email) {
    const target = String(email || '').trim().toLowerCase();
    const doc = await Signup.findOne({ email: target });
    return toPlainUser(doc);
  }

  async findById(id) {
    const doc = await Signup.findOne({ id: String(id) });
    return toPlainUser(doc);
  }

  async findByResetTokenHash(tokenHash) {
    const doc = await Signup.findOne({ 'reset.tokenHash': tokenHash });
    return toPlainUser(doc);
  }

  async all() {
    const docs = await Signup.find({});
    return docs.map(toPlainUser);
  }

  async create(user) {
    try {
      const created = await Signup.create({
        ...user,
        signupAt: user.signupAt || user.createdAt || new Date(),
        trialStartAt: user.trialStartAt || user.createdAt || new Date(),
        trialExpiresAt: user.trialExpiresAt || null,
        subscribedAt: user.subscribedAt || null,
        subscriptionExpiresAt: user.subscriptionExpiresAt || null
      });
      return toPlainUser(created);
    } catch (err) {
      if (err && err.code === 11000) {
        const dup = new Error('An account with this email already exists.');
        dup.code = 'USER_EXISTS';
        throw dup;
      }
      throw err;
    }
  }

  async mutate(id, mutator) {
    const doc = await Signup.findOne({ id: String(id) });
    if (!doc) return null;
    const plain = toPlainUser(doc);
    await mutator(plain);

    doc.name = plain.name;
    doc.email = plain.email;
    doc.role = plain.role || doc.role;
    doc.passwordHash = plain.passwordHash;
    doc.tokenVersion = Number(plain.tokenVersion || 0);
    doc.activeSessionId = plain.activeSessionId || null;
    doc.lastLoginAt = plain.lastLoginAt ? new Date(plain.lastLoginAt) : doc.lastLoginAt;
    doc.passwordChangedAt = plain.passwordChangedAt ? new Date(plain.passwordChangedAt) : doc.passwordChangedAt;
    doc.reset = plain.reset
      ? {
          tokenHash: plain.reset.tokenHash,
          createdAt: new Date(plain.reset.createdAt),
          expiresAt: new Date(plain.reset.expiresAt)
        }
      : null;
    doc.trialStartAt = plain.trialStartAt ? new Date(plain.trialStartAt) : doc.trialStartAt;
    doc.trialExpiresAt = plain.trialExpiresAt ? new Date(plain.trialExpiresAt) : doc.trialExpiresAt;
    doc.subscriptionStatus = plain.subscriptionStatus || doc.subscriptionStatus;
    doc.subscriptionPlan = plain.subscriptionPlan || doc.subscriptionPlan;
    doc.subscribedAt = plain.subscribedAt ? new Date(plain.subscribedAt) : null;
    doc.subscriptionExpiresAt = plain.subscriptionExpiresAt
      ? new Date(plain.subscriptionExpiresAt)
      : null;

    await doc.save();
    return toPlainUser(doc);
  }

  async recordLogin(entry) {
    const doc = await Login.create(entry);
    return typeof doc.toObject === 'function' ? doc.toObject() : doc;
  }

  async createSubscriptionRecord(sub) {
    const doc = await Subscription.create(sub);
    return typeof doc.toObject === 'function' ? doc.toObject() : doc;
  }

  async listSubscriptions(userId) {
    const docs = await Subscription.find({ userId: String(userId) }).sort({ startedAt: -1 });
    return docs.map((d) => (typeof d.toObject === 'function' ? d.toObject() : d));
  }

  static newId() {
    return crypto.randomUUID();
  }
}

module.exports = { MongoUserStore, toPlainUser };
