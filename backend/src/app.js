import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import morgan from 'morgan'
import cookieParser from 'cookie-parser'
import { pool } from './config/db.js'
import { createRateLimiter } from './utils/rateLimiter.js'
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

app.use(helmet())
app.use(cors({origin: process.env.CLIENT_URL , credentials: true }))
app.use(express.json({
    limit: '16kb',
    verify: (req, _res, buf) => {
        req.rawBody = buf;
    },
}))
app.use(cookieParser())
app.use(morgan('dev'))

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
app.use('/api/v1/schools/:schoolId/notifications', notificationsRoutes);
app.use('/api/v1/schools/:schoolId/profiles', schoolProfilesRoutes);
app.use('/api/v1/schools/:schoolId/transport', transportRoutes);
app.use('/api/v1/schools/:schoolId/admin', adminRoutes);
app.use('/api/v1/schools', schoolsRoutes);

app.use(notFound);
app.use(errorHandler);


export default app;



