/* Small JSON-file backed user store for the standalone auth server.
   Designed for a single Node process (all writes are serialized in-process).
   Swap this module for better-sqlite3 later without touching routes. */
const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

const clone = (value) => (value == null ? value : JSON.parse(JSON.stringify(value)));

class UserStore {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.filePath = path.join(dataDir, 'users.json');
    this.state = { version: 1, users: [], logins: [], subscriptions: [], updatedAt: null };
    this._queue = Promise.resolve();
  }

  async init() {
    await fs.mkdir(this.dataDir, { recursive: true });
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.users)) {
        this.state = {
          version: 1,
          users: parsed.users,
          logins: Array.isArray(parsed.logins) ? parsed.logins : [],
          subscriptions: Array.isArray(parsed.subscriptions) ? parsed.subscriptions : [],
          updatedAt: parsed.updatedAt || null
        };
      }
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
      await this._persist();
    }
    return this;
  }

  _persist() {
    const tmp = `${this.filePath}.${process.pid}.tmp`;
    return fs.writeFile(tmp, JSON.stringify(this.state, null, 2), 'utf8').then(() =>
      fs.rename(tmp, this.filePath)
    );
  }

  /** Serialize an async read-modify-write operation. */
  withLock(work) {
    const run = this._queue.then(() => work());
    this._queue = run.catch(() => {});
    return run;
  }

  findByEmail(email) {
    const target = String(email || '').trim().toLowerCase();
    return clone(this.state.users.find((u) => u.email === target) || null);
  }

  findById(id) {
    return clone(this.state.users.find((u) => String(u.id) === String(id)) || null);
  }

  findByResetTokenHash(tokenHash) {
    return clone(this.state.users.find((u) => u.reset && u.reset.tokenHash === tokenHash) || null);
  }

  all() {
    return clone(this.state.users);
  }

  create(user) {
    return this.withLock(async () => {
      if (this.state.users.some((u) => u.email === user.email)) {
        const err = new Error('An account with this email already exists.');
        err.code = 'USER_EXISTS';
        throw err;
      }
      this.state.users.push(clone(user));
      this.state.updatedAt = new Date().toISOString();
      await this._persist();
      return clone(user);
    });
  }

  /** Mutate a user inside the write lock. Mutator may mutate `user` in place. */
  mutate(id, mutator) {
    return this.withLock(async () => {
      const user = this.state.users.find((u) => String(u.id) === String(id));
      if (!user) return null;
      await mutator(user);
      this.state.updatedAt = new Date().toISOString();
      await this._persist();
      return clone(user);
    });
  }

  recordLogin(entry) {
    return this.withLock(async () => {
      const record = { id: crypto.randomUUID(), ...clone(entry) };
      this.state.logins.unshift(record);
      this.state.logins = this.state.logins.slice(0, 500);
      this.state.updatedAt = new Date().toISOString();
      await this._persist();
      return clone(record);
    });
  }

  createSubscriptionRecord(sub) {
    return this.withLock(async () => {
      const record = { id: crypto.randomUUID(), ...clone(sub) };
      this.state.subscriptions.unshift(record);
      this.state.updatedAt = new Date().toISOString();
      await this._persist();
      return clone(record);
    });
  }

  listSubscriptions(userId) {
    return clone(this.state.subscriptions.filter((s) => String(s.userId) === String(userId)));
  }

  static newId() {
    return crypto.randomUUID();
  }
}

module.exports = { UserStore };
