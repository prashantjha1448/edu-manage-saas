import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import { pool } from './config/db.js'
import { pingMongo } from './config/mongo.js'
import { pingRedis } from './config/redis.js'
import { ApiError } from './utils/ApiError.js'
import { sanitizeInputs } from './middlewares/sanitize.middleware.js'
import { requestLogger } from './utils/logger.js'
import { createRateLimiter, getVerifiedAuthSubject } from './utils/rateLimiter.js'
import { openApiSpec, renderDocsHtml } from './docs/openapi.js'
import authRoutes, { meRouter } from './modules/auth/auth.routes.js'
import studentsRoutes from './modules/students/students.routes.js'
import transfersRoutes from './modules/transfers/transfers.routes.js'
import onboardingRoutes from './modules/onboarding/onboarding.routes.js'
import attendanceRoutes from './modules/attendance/attendance.routes.js'
import schoolsRoutes from './modules/schools/schools.routes.js'
import feesRoutes, { razorpayWebhookRouter } from './modules/fees/fees.routes.js'
import academicsRoutes from './modules/academics/academics.routes.js'
import notificationsRoutes from './modules/notifications/notifications.routes.js'
import schoolProfilesRoutes, { globalProfilesRouter } from './modules/profiles/profiles.routes.js'
import transportRoutes from './modules/transport/transport.routes.js'
import adminRoutes from './modules/admin/admin.routes.js'
import platformRoutes from './modules/platform/platform.routes.js'
import leavesRoutes from './modules/leaves/leaves.routes.js'
import salaryRoutes from './modules/salary/salary.routes.js'
import {
  resolveLocalPrivateDocumentPath,
  resolveLocalPublicMediaPath,
  verifyLocalPrivateDocumentToken,
} from './utils/cloudinary.js'
import { errorHandler, notFound } from './middlewares/errorHandler.js'



const app = express()

// Respect X-Forwarded-For behind AWS ALB / Nginx / reverse proxies
app.set('trust proxy', 1)

// Unauthenticated & IP flood limiter (verified authenticated traffic uses per-tenant, per-user bucket below)
const apiLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 300,
    prefix: 'rl:api:ip',
    keyScope: 'ip',
    skip: (req) => Boolean(getVerifiedAuthSubject(req)),
    message: 'Too many requests from this IP. Please slow down.',
})

// Authenticated tenant-aware and user-aware API limiter (isolated per school + user)
const tenantUserApiLimiter = createRateLimiter({
    windowMs: 5 * 60 * 1000,
    max: 300,
    prefix: 'rl:api:tenant-user',
    keyScope: 'tenant-user',
    skip: (req) => !getVerifiedAuthSubject(req),
    message: 'Too many API requests for your session. Please slow down.',
})

const DEV_LOCAL_ORIGINS = [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:5174',
    'http://127.0.0.1:5174',
    'http://localhost:3001',
    'http://127.0.0.1:3001',
];

export const getAllowedOrigins = (env = process.env) => {
    const configured = [env.CLIENT_URL, env.SUPERADMIN_URL, env.LANDING_URL]
        .filter(Boolean)
        .join(',');
    const origins = configured
        .split(',')
        .map((item) => item.trim().replace(/\/+$/, ''))
        .filter(Boolean);

    if (env.NODE_ENV !== 'production') {
        origins.push(...DEV_LOCAL_ORIGINS);
    }

    return new Set(origins);
};

const DEV_LOCAL_ORIGIN_REGEX = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\]):\d{2,5}$/i;

export const isDevLocalOrigin = (origin, env = process.env) =>
    env.NODE_ENV !== 'production' && typeof origin === 'string' && DEV_LOCAL_ORIGIN_REGEX.test(origin);

app.use(helmet())
app.use(cors({
    origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (getAllowedOrigins().has(origin) || isDevLocalOrigin(origin)) {
            return callback(null, true);
        }
        return callback(new ApiError(403, 'CORS origin not allowed'));
    },
    credentials: true,
}))
app.use(express.json({
    limit: '16kb',
    verify: (req, _res, buf) => {
        req.rawBody = buf;
    },
}))
app.use(cookieParser())
app.use(sanitizeInputs)
app.use(requestLogger)

const getDependenciesHealth = async () => {
    const [pgRes, mongoOk, redisOk] = await Promise.all([
        pool
            .query('SELECT 1')
            .then(() => 'up')
            .catch(() => 'down'),
        process.env.MONGODB_URI
            ? pingMongo().then((ok) => (ok ? 'up' : 'down')).catch(() => 'down')
            : Promise.resolve('not_configured'),
        process.env.REDIS_URL
            ? pingRedis().then((ok) => (ok ? 'up' : 'down')).catch(() => 'down')
            : Promise.resolve('not_configured'),
    ]);
    return {
        postgres: pgRes,
        mongodb: mongoOk,
        redis: redisOk,
    };
};

// API docs & health probes bypass strict /api/v1 brute-force throttling
app.get('/health', async (_req, res) => {
    const services = await getDependenciesHealth();
    const isProd = process.env.NODE_ENV === 'production';
    const healthy =
        services.postgres === 'up' &&
        services.mongodb !== 'down' &&
        services.redis !== 'down' &&
        (!isProd || (services.mongodb === 'up' && services.redis === 'up'));

    return res.status(healthy ? 200 : 503).json({
        success: healthy,
        status: healthy ? 'ok' : 'degraded',
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
        services,
    });
})

app.get('/api/v1/docs.json', (_req, res) => {
    res.status(200).json(openApiSpec);
})

app.get('/api/v1/docs', (_req, res) => {
    res.status(200).type('html').send(renderDocsHtml());
})

// Health probes & HMAC-verified payment webhooks bypass IP rate limiter
app.get('/api/v1/health',(req , res)=>{
    res.json({
        success : true , message : "SCHOOL MANAGEMENT SYSTM IS RUNNING ..."
    })
})

app.get('/api/v1/health/ready', async (_req, res) => {
    const services = await getDependenciesHealth();
    const ready = services.postgres === 'up';
    return res.status(ready ? 200 : 503).json({
        success: ready,
        status: ready ? 'ready' : 'degraded',
        db: services.postgres,
        services,
    });
})

app.use('/api/v1/webhooks', razorpayWebhookRouter);
app.use('/api/v1', apiLimiter, tenantUserApiLimiter)

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/me', meRouter);
app.use('/api/v1/profiles', globalProfilesRouter);
app.use('/api/v1/schools/:schoolId/students', studentsRoutes);
app.use('/api/v1/schools/:schoolId/transfers', transfersRoutes);
app.use('/api/v1/schools/:schoolId/onboarding', onboardingRoutes);
app.use('/api/v1/schools/:schoolId/attendance', attendanceRoutes);
app.use('/api/v1/schools/:schoolId/fees', feesRoutes);
app.use('/api/v1/schools/:schoolId/academics', academicsRoutes);
app.use('/api/v1/schools/:schoolId/leaves', leavesRoutes);
app.use('/api/v1/schools/:schoolId/salary-slips', salaryRoutes);
app.use('/api/v1/schools/:schoolId/notifications', notificationsRoutes);
app.use('/api/v1/schools/:schoolId/profiles', schoolProfilesRoutes);
app.use('/api/v1/schools/:schoolId/transport', transportRoutes);
app.use('/api/v1/schools/:schoolId/admin', adminRoutes);

// Signed short-lived private admission document viewer (HMAC-verified, strict no-sniff)
app.get('/api/v1/admission-documents/:docId/file', async (req, res, next) => {
  try {
    const docId = Number(req.params.docId);
    const exp = req.query.exp;
    const sig = req.query.sig;
    if (!Number.isInteger(docId) || docId <= 0 || !exp || !sig) {
      throw new ApiError(401, 'Valid signed document token is required');
    }
    const { rows } = await pool.query(
      `SELECT id, public_id, storage_provider, mime_type, original_filename
       FROM admission_documents WHERE id = $1 LIMIT 1`,
      [docId]
    );
    const doc = rows[0];
    if (!doc || doc.storage_provider !== 'local_private') {
      throw new ApiError(404, 'Private document not found');
    }
    const valid = verifyLocalPrivateDocumentToken({
      documentId: doc.id,
      storageKey: doc.public_id,
      expiresAtUnix: exp,
      signature: sig,
    });
    if (!valid) {
      throw new ApiError(401, 'Signed document URL is invalid or expired');
    }
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Cache-Control', 'private, no-store');
    res.type(doc.mime_type || 'application/octet-stream');
    res.sendFile(resolveLocalPrivateDocumentPath(doc.public_id));
  } catch (err) {
    next(err);
  }
});

// Safe read-only local fallback media stream (branding logos, banners, profile photos)
app.get('/api/v1/schools/:schoolId/media/:folder/:filename', (req, res, next) => {
  try {
    const schoolId = Number(req.params.schoolId);
    if (!Number.isInteger(schoolId) || schoolId <= 0) {
      throw new ApiError(400, 'Valid schoolId is required');
    }
    const fullPath = resolveLocalPublicMediaPath({
      schoolId,
      folder: String(req.params.folder || ''),
      filename: String(req.params.filename || ''),
    });
    res.set('X-Content-Type-Options', 'nosniff');
    res.sendFile(fullPath, (err) => {
      if (err) next(new ApiError(404, 'Media file not found'));
    });
  } catch (err) {
    next(err);
  }
});

app.use('/api/v1/schools', schoolsRoutes);
app.use('/api/v1/platform', platformRoutes);

app.use(notFound);
app.use(errorHandler);


export default app;



