const NUMERIC_TYPES = new Set([20, 21, 23, 700, 701, 1700]);

function placeholders(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

function normalize(result) {
  if (!result.fields?.length || !result.rows?.length) return result;
  const columns = result.fields
    .map((field, index) => (NUMERIC_TYPES.has(field.dataTypeID) ? index : -1))
    .filter((index) => index >= 0);
  if (!columns.length) return result;
  result.rows = result.rows.map((row) => {
    const copy = { ...row };
    for (const index of columns) {
      const key = result.fields[index].name;
      if (typeof copy[key] === "string") copy[key] = Number(copy[key]);
    }
    return copy;
  });
  return result;
}

class Adapter {
  constructor(runner) {
    this.runner = runner;
  }
  async query(sql, params = []) {
    return normalize(await this.runner.query(placeholders(sql), params));
  }
  prepare(sql) {
    return {
      get: async (...params) => (await this.query(sql, params)).rows[0],
      all: async (...params) => (await this.query(sql, params)).rows,
      run: async (...params) => {
        const result = await this.query(sql, params);
        return {
          changes: result.affectedRows ?? result.rowCount ?? 0,
          lastInsertRowid: result.rows?.[0]?.id,
        };
      },
    };
  }
  async exec(sql) {
    await this.runner.exec(sql);
  }
  async close() {
    await this.runner.close();
  }
}

class PgAdapter extends Adapter {
  constructor(pool) {
    super(pool);
    this.pool = pool;
  }
  async exec(sql) {
    await this.pool.query(sql);
  }
  async transaction(work) {
    const client = await this.pool.connect();
    const tx = new Adapter({
      query: (sql, params) => client.query(sql, params),
      exec: (sql) => client.query(sql),
      close: async () => {},
    });
    try {
      await client.query("BEGIN");
      const result = await work(tx);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  async close() {
    await this.pool.end();
  }
}

class PGliteAdapter extends Adapter {
  constructor(client) {
    super({
      query: (sql, params) => client.query(sql, params),
      exec: (sql) => client.exec(sql),
      close: () => client.close(),
    });
    this.client = client;
  }
  async transaction(work) {
    return this.client.transaction((client) =>
      work(
        new Adapter({
          query: (sql, params) => client.query(sql, params),
          exec: (sql) => client.exec(sql),
          close: async () => {},
        }),
      ),
    );
  }
}

export async function openDatabase({
  url = process.env.DATABASE_URL,
  path = process.env.PGLITE_PATH,
} = {}) {
  if (url) {
    const { default: pg } = await import("pg");
    const remote = !/localhost|127\.0\.0\.1/.test(url);
    const pool = new pg.Pool({
      connectionString: url,
      max: Number(process.env.PG_POOL_MAX || 3),
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 10000,
      ...(remote ? { ssl: true } : {}),
    });
    return new PgAdapter(pool);
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const client = new PGlite(path && path !== ":memory:" ? path : undefined);
  await client.waitReady;
  return new PGliteAdapter(client);
}
