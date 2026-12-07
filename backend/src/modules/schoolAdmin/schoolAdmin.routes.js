import { Router } from 'express';
import { pool } from '../../config/db.js';
import {
  evaluateLicenseRecord,
  fetchSchoolLicenseFromDb,
  requireActiveLicense,
  requireFeature,
} from '../../middlewares/license.middleware.js';
import {
  ADMIN_PERMISSION_CATALOG,
  GRANULAR_PERMISSION_CATALOG,
  requireAnyPermission,
  resolveUserRbacContext,
} from '../../middlewares/rbac.middleware.js';
import phase1Router from './phase1.academicsSetup.js';
import phase2Router from './phase2.people.js';
import phase3Router from './phase3.lifecycle.js';
import phase4Router from './phase4.attendance.js';
import phase5Router from './phase5.timetable.js';
import phase6Router from './phase6.examsResults.js';
import phase7Router from './phase7.finance.js';
import phase8Router from './phase8.communication.js';
import phase9Router from './phase9.transport.js';
import phase10Router from './phase10.extras.js';
import phase11Router from './phase11.cms.js';
import phase12Router from './phase12.reportsSettings.js';
import rbacRouter from './rbac.routes.js';
import staffAccountsRouter from './staffAccounts.routes.js';
import mediaRouter from './media.routes.js';

export const getAdminSessionMeta = async (req, res) => {
  const [{ rows: schoolRows }, rawLicense, rbacCtx] = await Promise.all([
    pool.query(`SELECT id, name, code, email, phone FROM schools WHERE id = $1 LIMIT 1`, [
      req.schoolId,
    ]),
    fetchSchoolLicenseFromDb(req.schoolId),
    resolveUserRbacContext({
      schoolId: req.schoolId,
      userId: req.user?.id || null,
      roles: req.schoolRoles || ['admin'],
    }),
  ]);

  const verdict = evaluateLicenseRecord(rawLicense);
  res.json({
    success: true,
    data: {
      school: schoolRows[0] || null,
      license: {
        allowed: verdict.allowed,
        status: verdict.status,
        message: verdict.message || null,
        warningHeader: verdict.warningHeader || null,
        expiresAt: verdict.expiresAt || rawLicense?.ends_at || null,
        planCode: rawLicense?.plan_code || null,
        planName: rawLicense?.plan_name || null,
        features: verdict.license?.features || {},
      },
      roles: req.schoolRoles || [],
      assignedRoles: rbacCtx.assignedRoles,
      departmentIds: rbacCtx.departmentIds,
      permissionScopes: rbacCtx.scopes,
      permissions: rbacCtx.permissions,
      permissionCatalog: ADMIN_PERMISSION_CATALOG,
      granularPermissionCatalog: GRANULAR_PERMISSION_CATALOG,
    },
  });
};

const erpRouter = Router({ mergeParams: true });
erpRouter.use(requireActiveLicense);

erpRouter.use('/setup', phase1Router);
erpRouter.use('/people', phase2Router);
erpRouter.use('/lifecycle', phase3Router);
erpRouter.use('/attendance', phase4Router);
erpRouter.use('/timetable', phase5Router);
erpRouter.use('/exams', phase6Router);
erpRouter.use('/finance', phase7Router);
erpRouter.use('/communication', phase8Router);
erpRouter.use('/transport', phase9Router);
erpRouter.use('/extras', phase10Router);
erpRouter.use('/cms', phase11Router);
erpRouter.use('/reports', phase12Router);
erpRouter.use('/rbac', rbacRouter);
erpRouter.use('/staff-accounts', staffAccountsRouter);
erpRouter.use('/media', mediaRouter);

erpRouter.get(
  '/labs',
  requireFeature('labs'),
  requireAnyPermission('labs.view', 'labs.manage', 'extras.manage'),
  async (req, res) => {
    res.json({
      success: true,
      data: {
        module: 'labs',
        enabled: true,
        schoolId: req.schoolId,
      },
    });
  }
);

export default erpRouter;
