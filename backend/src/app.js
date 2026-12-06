import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import { pool } from './config/db.js'
import { ApiError } from './utils/ApiError.js'
import { requestLogger } from './utils/logger.js'
import { createRateLimiter } from './utils/rateLimiter.js'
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
import { errorHandler, notFound } from './middlewares/errorHandler.js'



const app = express()

// Respect X-Forwarded-For behind AWS ALB / Nginx / reverse proxies
app.set('trust proxy', 1)

const apiLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 300,
    prefix: 'rl:api',
    message: 'Too many requests. Please slow down.',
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
        .map((item) => item.trim())
        .filter(Boolean);

    if (env.NODE_ENV !== 'production') {
        origins.push(...DEV_LOCAL_ORIGINS);
    }

    return new Set(origins);
};

app.use(helmet())
app.use(cors({
    origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (getAllowedOrigins().has(origin)) return callback(null, true);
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
app.use(requestLogger)

// API docs & health probes bypass strict /api/v1 brute-force throttling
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
    try {
        await pool.query('SELECT 1');
        return res.status(200).json({ success: true, status: 'ready', db: 'up' });
    } catch {
        return res.status(503).json({ success: false, status: 'degraded', db: 'down' });
    }
})

app.use('/api/v1/webhooks', razorpayWebhookRouter);
app.use('/api/v1', apiLimiter)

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
app.use('/api/v1/schools', schoolsRoutes);
app.use('/api/v1/platform', platformRoutes);

app.use(notFound);
app.use(errorHandler);


export default app;



