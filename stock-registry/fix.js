const mysql = require('mysql2/promise');
const fs = require('fs');

async function main() {
  try {
    const pool = mysql.createPool({
      host: 'localhost',
      port: 3306,
      user: 'root',
      password: 'root',
      database: 'stock_registry',
    });
    console.log("Connecting...");
    await pool.query("ALTER TABLE stock_items ADD COLUMN type ENUM('ASSET', 'CONSUMABLE') NOT NULL DEFAULT 'CONSUMABLE';");
    console.log("Altered stock_items.");
    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}
main();
