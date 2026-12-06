// Small transactional database double. Real MongoDB checks live in scorecards.mongo.test.cjs.
const assert = require('node:assert/strict');
function memoryDatabase({ beforeWrite = () => {}, onCommit = () => {} } = {}) {
  let committed = new Map();
  let transactionTail = Promise.resolve();
  let scans = 0;
  const docs = name => {
    if (!committed.has(name)) committed.set(name, []);
    return committed.get(name);
  };
  const database = { collection(name) {
    const data = options => {
      const state = options?.session?.draft ?? committed;
      if (!state.has(name)) state.set(name, []);
      return state.get(name);
    };
    const matches = (row, filter) => Object.entries(filter).every(([key, value]) => {
      if (value && typeof value === 'object') return Object.entries(value).every(([op, bound]) =>
        op === '$gte' ? row[key] >= bound : op === '$lte' ? row[key] <= bound : op === '$gt' ? row[key] > bound : false);
      return row[key] === value;
    });
    return {
      async createIndex() {},
      async findOne(filter, options) { return structuredClone(data(options).find(row => matches(row, filter)) ?? null); },
      find(filter) {
        scans++;
        let result = data().filter(row => matches(row, filter)).map(row => structuredClone(row));
        const cursor = {
          sort(order) {
            result.sort((a, b) => {
              for (const [key, direction] of Object.entries(order)) {
                if (a[key] < b[key]) return -direction;
                if (a[key] > b[key]) return direction;
              }
              return 0;
            });
            return cursor;
          },
          limit(count) { result = result.slice(0, count); return cursor; },
          project(fields) { result = result.map(row => Object.fromEntries(Object.keys(fields).filter(k => fields[k] && k in row).map(k => [k, row[k]]))); return cursor; },
          async *[Symbol.asyncIterator]() { yield* result; },
          async toArray() { return result; },
          async close() {}
        };
        return cursor;
      },
      async insertOne(doc, options) {
        beforeWrite(name);
        const rows = data(options);
        if (rows.some(row => row._id === doc._id)) throw Object.assign(new Error('Duplicate'), { code: 11000 });
        rows.push(structuredClone(doc));
      },
      async replaceOne(filter, doc, options) {
        beforeWrite(name);
        const rows = data(options), i = rows.findIndex(row => matches(row, filter));
        if (i === -1) { if (options?.upsert) rows.push(structuredClone(doc)); }
        else rows[i] = structuredClone(doc);
      },
      async bulkWrite(operations, options) {
        for (const { replaceOne: op } of operations) {
          await this.replaceOne(op.filter, op.replacement, { ...options, upsert: op.upsert });
        }
      }
    };
  }};
  const client = { startSession() {
    const session = {
      draft: null,
      async withTransaction(callback) {
        const previous = transactionTail;
        let release;
        transactionTail = new Promise(resolve => { release = resolve; });
        await previous;
        session.draft = structuredClone(committed);
        try {
          const result = await callback();
          committed = session.draft;
          onCommit();
          return result;
        } finally { session.draft = null; release(); }
      },
      async endSession() { assert.equal(session.draft, null); }
    };
    return session;
  }};
  return { database, client, docs, scanCount: () => scans };
}
module.exports = { memoryDatabase };
