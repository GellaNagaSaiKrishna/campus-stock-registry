import mysql from 'mysql2/promise';

/**
 * Global declaration for maintaining a single MySQL connection pool
 * across hot-reloads during Next.js development.
 */
declare global {
  // eslint-disable-next-line no-var
  var __mysqlPool: mysql.Pool | undefined;
}

/**
 * MySQL connection pool configuration loaded from environment variables
 * with sensible fallbacks for development.
 */
const poolConfig: mysql.PoolOptions = {
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '3306', 10),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'stock_registry',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
};

/**
 * Exported singleton MySQL connection pool using mysql2/promise.
 */
export const pool: mysql.Pool = global.__mysqlPool || mysql.createPool(poolConfig);

if (process.env.NODE_ENV !== 'production') {
  global.__mysqlPool = pool;
}

/**
 * Helper function to execute a parameterized SQL query using the pool.
 *
 * @template T - Expected shape of the return rows
 * @param sql - SQL query string
 * @param params - Optional parameter bindings for the prepared statement
 * @returns Promise resolving to the query result rows cast as type T
 */
export async function query<T>(sql: string, params?: any[]): Promise<T> {
  const [rows] = await pool.query(sql, params);
  return rows as T;
}

export default pool;
