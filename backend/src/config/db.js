import dns from 'dns';
import pg from 'pg';

// Avoid intermittent IPv6 DNS lookup stalls on macOS / mobile hotspots reaching Neon Postgres
dns.setDefaultResultOrder('ipv4first');

export const pool = new pg.Pool({
  connectionString: process.env.NEON_DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

pool.on('error', (err) => {
  console.error('Unexpected idle DB client error:', err.message);
});

export const TestDB = async () => {
  const res = await pool.query('SELECT NOW()');
  console.log('NEON DB connected at ', res.rows[0].now);
};
