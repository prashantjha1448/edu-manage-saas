import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool } from './db.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../sql');

const migrate = async () => {
  await pool.query(`CREATE TABLE IF NOT EXISTS migrations (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) UNIQUE NOT NULL,
    run_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);

  const done = (await pool.query('SELECT name FROM migrations')).rows.map((r) => r.name);
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();

  for (const file of files) {
    if (done.includes(file)) continue;
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO migrations (name) VALUES ($1)', [file]);
      await client.query('COMMIT');
      console.log('Ran:', file);
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('Failed:', file, err.message);
      process.exit(1);
    } finally {
      client.release();
    }
  }
  console.log('Migrations done');
  await pool.end();
};

migrate();