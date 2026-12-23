import pg from "pg";

// Keep DATE columns as "YYYY-MM-DD" text so a day never shifts with the server's time zone.
pg.types.setTypeParser(1082, (value) => value);

export type Db = Pick<pg.Pool, "query">;

export function createPool(connectionString = process.env.DATABASE_URL): pg.Pool {
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  const ssl = /sslmode=require/.test(connectionString) ? { rejectUnauthorized: false } : undefined;
  return new pg.Pool({ connectionString, ssl, max: 5 });
}
