import dns from 'dns';
import dnsPromises from 'dns/promises';
import net from 'net';
import pg from 'pg';

// Avoid intermittent IPv6 DNS lookup stalls on macOS / mobile hotspots reaching Neon Postgres
dns.setDefaultResultOrder('ipv4first');

const publicDnsResolver = new dnsPromises.Resolver();
publicDnsResolver.setServers(['1.1.1.1', '8.8.8.8']);

const dnsCache = new Map();
const DNS_CACHE_TTL_MS = 30_000;

export const resolveIpv4WithFallback = async (hostname) => {
  if (net.isIP(hostname) !== 0) {
    return [hostname];
  }

  const cached = dnsCache.get(hostname);
  if (cached && cached.expiresAt > Date.now() && cached.addresses.length > 0) {
    return cached.addresses;
  }

  try {
    const res = await dnsPromises.lookup(hostname, { family: 4, all: true });
    const ips = res.map((entry) => entry.address).filter(Boolean);
    if (ips.length > 0) {
      dnsCache.set(hostname, { addresses: ips, expiresAt: Date.now() + DNS_CACHE_TTL_MS });
      return ips;
    }
  } catch {
    // Fall through to c-ares IPv4 resolver when OS getaddrinfo returns ENOTFOUND/EAI_AGAIN
  }

  for (const resolveFn of [
    (h) => dnsPromises.resolve4(h),
    (h) => publicDnsResolver.resolve4(h),
  ]) {
    try {
      const ips = await resolveFn(hostname);
      if (Array.isArray(ips) && ips.length > 0) {
        dnsCache.set(hostname, { addresses: ips, expiresAt: Date.now() + DNS_CACHE_TTL_MS });
        return ips;
      }
    } catch {
      // Try next resolver
    }
  }

  throw Object.assign(new Error(`getaddrinfo ENOTFOUND ${hostname}`), {
    code: 'ENOTFOUND',
    errno: -3008,
    syscall: 'getaddrinfo',
    hostname,
  });
};

const resilientLookup = (hostname, options, callback) => {
  let opts = options;
  let cb = callback;
  if (typeof opts === 'function') {
    cb = opts;
    opts = {};
  }
  resolveIpv4WithFallback(hostname)
    .then((ips) => {
      if (opts?.all) {
        cb(
          null,
          ips.map((address) => ({ address, family: 4 }))
        );
      } else {
        cb(null, ips[0], 4);
      }
    })
    .catch((err) => cb(err));
};

const createResilientSocket = () => {
  const socket = new net.Socket();
  const baseConnect = net.Socket.prototype.connect;
  socket.connect = (portOrOptions, hostOrCb, maybeCb) => {
    if (typeof portOrOptions === 'object' && portOrOptions !== null) {
      return baseConnect.call(
        socket,
        { ...portOrOptions, lookup: resilientLookup },
        hostOrCb
      );
    }
    if (typeof hostOrCb === 'string') {
      return baseConnect.call(
        socket,
        { port: portOrOptions, host: hostOrCb, lookup: resilientLookup },
        maybeCb
      );
    }
    return baseConnect.call(socket, portOrOptions, hostOrCb, maybeCb);
  };
  return socket;
};

export const pool = new pg.Pool({
  connectionString: process.env.NEON_DATABASE_URL,
  stream: createResilientSocket,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

pool.on('error', (err) => {
  console.error('Unexpected idle DB client error:', err.message);
});

const TRANSIENT_CONNECT_CODES = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', 'ECONNRESET']);

export const TestDB = async ({ retries = 3, delayMs = 1500 } = {}) => {
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const res = await pool.query('SELECT NOW() AS now, current_database() AS db_name');
      console.log(`[Neon PostgreSQL (${res.rows[0].db_name})] connected successfully at ${res.rows[0].now}`);
      return res.rows[0];
    } catch (err) {
      lastErr = err;
      if (!TRANSIENT_CONNECT_CODES.has(err?.code) || attempt >= retries) {
        throw err;
      }
      console.warn(
        `Neon DB startup check retry ${attempt}/${retries} (${err.code || err.message})...`
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastErr;
};
