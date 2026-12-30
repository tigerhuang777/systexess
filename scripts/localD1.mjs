import { DatabaseSync } from 'node:sqlite';

/**
 * Lightweight Cloudflare D1-compatible adapter backed by Node 22 built-in node:sqlite.
 * Executes real SQLite SQL so local dev (`scripts/dev.mjs`) and unit tests (`worker.test.ts`)
 * validate the exact same SQL schema, constraints, bindings, and queries as production D1.
 */
export function createLocalD1(dbPath = ':memory:') {
  const sqlite = new DatabaseSync(dbPath);
  sqlite.exec('PRAGMA journal_mode = WAL;');

  function makePrepared(sql, boundParams = []) {
    return {
      _sql: sql,
      _params: boundParams,

      bind(...values) {
        for (let i = 0; i < values.length; i++) {
          if (values[i] === undefined) {
            throw new Error(`D1_TYPE_ERROR: Parameter at index ${i} is undefined (use null instead)`);
          }
        }
        return makePrepared(sql, values);
      },

      async all() {
        const stmt = sqlite.prepare(sql);
        const rows = stmt.all(...boundParams);
        return {
          success: true,
          results: rows.map((r) => ({ ...r })),
          meta: { changes: 0, last_row_id: 0 },
        };
      },

      async first(colName) {
        const stmt = sqlite.prepare(sql);
        const row = stmt.get(...boundParams);
        if (!row) return null;
        const plain = { ...row };
        if (typeof colName === 'string') {
          return Object.prototype.hasOwnProperty.call(plain, colName) ? plain[colName] : null;
        }
        return plain;
      },

      async run() {
        const stmt = sqlite.prepare(sql);
        const info = stmt.run(...boundParams);
        return {
          success: true,
          results: [],
          meta: {
            changes: Number(info?.changes ?? 0),
            last_row_id: Number(info?.lastInsertRowid ?? 0),
          },
        };
      },
    };
  }

  return {
    prepare(sql) {
      return makePrepared(sql, []);
    },

    async batch(statements) {
      const results = [];
      sqlite.exec('BEGIN');
      try {
        for (const st of statements) {
          const isSelect = /^\s*(SELECT|PRAGMA|WITH)\b/i.test(st._sql);
          if (isSelect) {
            results.push(await st.all());
          } else {
            results.push(await st.run());
          }
        }
        sqlite.exec('COMMIT');
        return results;
      } catch (err) {
        try {
          sqlite.exec('ROLLBACK');
        } catch {
          // Ignore rollback failure if transaction already aborted
        }
        throw err;
      }
    },

    async exec(sql) {
      sqlite.exec(sql);
      return { count: 1, duration: 0 };
    },

    close() {
      sqlite.close();
    },
  };
}
