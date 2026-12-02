/* BE-01: Database, Migrations & Data Integrity Engine
   Owner: Backend Developer (Data Layer)
   Target Desktop Tech: better-sqlite3 (WAL mode, foreign_keys = ON, pre-migration backups) */

const path = require('path');

class DatabaseManager {
  constructor(userDataDir) {
    this.dbPath = path.join(userDataDir, 'billium.db');
    this.monotonicSeq = 0;
  }

  init() {
    // Placeholder scaffold: open better-sqlite3 in WAL mode and run migrations.
    return { dbPath: this.dbPath, mode: 'scaffold' };
  }

  nextSequence() {
    this.monotonicSeq += 1;
    return this.monotonicSeq;
  }

  withTransaction(workFn) {
    // Wrap multi-table operations (checkout + receipt# + KDS ticket) atomically.
    return workFn(this);
  }
}

module.exports = { DatabaseManager };
