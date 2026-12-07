import { pool } from '../config/db.js';
import { ApiError } from '../utils/ApiError.js';

export const PERMISSION_SCOPES = ['own', 'assigned_class', 'department', 'school'];
const SCOPE_RANK = { own: 1, assigned_class: 2, department: 3, school: 4 };

export const ADMIN_PERMISSION_CATALOG = [
  { key: 'academics.manage', label: 'Academic Setup & Calendar', group: 'Academics' },
  { key: 'people.manage', label: 'People Directory & Credentials', group: 'People' },
  { key: 'admissions.manage', label: 'Enquiries, Admissions & TC', group: 'Admissions' },
  { key: 'attendance.manage', label: 'Attendance & Leave Approvals', group: 'Attendance' },
  { key: 'timetable.manage', label: 'Timetable & Substitutions', group: 'Academics' },
  { key: 'exams.manage', label: 'Exams, Marks & Report Cards', group: 'Academics' },
  { key: 'fees.manage', label: 'Fees, Receipts, Expenses & Payroll', group: 'Finance' },
  { key: 'communication.manage', label: 'Notices, Events & Templates', group: 'Communication' },
  { key: 'transport.manage', label: 'Transport Routes, Buses & Mapping', group: 'Operations' },
  { key: 'extras.manage', label: 'Library, Inventory & Gate Pass', group: 'Operations' },
  { key: 'cms.manage', label: 'School Website CMS', group: 'CMS' },
  { key: 'reports.view', label: 'Analytics & Exports', group: 'Reports' },
  { key: 'settings.manage', label: 'School Settings, Audit & RBAC', group: 'Security' },
];

export const GRANULAR_PERMISSION_CATALOG = [
  { key: 'dashboard.view', label: 'View School Dashboard', group: 'Dashboard', module: null, action: 'view', legacyKey: 'reports.view' },

  // Academics & Structure
  { key: 'academics.view', label: 'View Classes, Sections & Subjects', group: 'Academics', module: 'academics', action: 'view', legacyKey: 'academics.manage' },
  { key: 'academics.create', label: 'Create Classes, Sections & Subjects', group: 'Academics', module: 'academics', action: 'create', legacyKey: 'academics.manage' },
  { key: 'academics.edit', label: 'Edit Academic Structure', group: 'Academics', module: 'academics', action: 'edit', legacyKey: 'academics.manage' },
  { key: 'academics.delete', label: 'Delete Unused Classes/Sections', group: 'Academics', module: 'academics', action: 'delete', legacyKey: 'academics.manage' },
  { key: 'academics.manage', label: 'Full Academic Setup Control', group: 'Academics', module: 'academics', action: 'manage', legacyKey: 'academics.manage' },

  // People
  { key: 'people.view', label: 'View Student, Teacher & Staff Directory', group: 'People', module: null, action: 'view', legacyKey: 'people.manage' },
  { key: 'people.create', label: 'Add Staff / Teachers / Parents', group: 'People', module: null, action: 'create', legacyKey: 'people.manage' },
  { key: 'people.edit', label: 'Edit Directory Profiles', group: 'People', module: null, action: 'edit', legacyKey: 'people.manage' },
  { key: 'people.delete', label: 'Deactivate People Records', group: 'People', module: null, action: 'delete', legacyKey: 'people.manage' },
  { key: 'people.manage', label: 'Full People & Credentials Management', group: 'People', module: null, action: 'manage', legacyKey: 'people.manage' },

  // Admissions
  { key: 'admissions.view', label: 'View Enquiries & Applications', group: 'Admissions', module: 'admissions', action: 'view', legacyKey: 'admissions.manage' },
  { key: 'admissions.create', label: 'Create Enquiries & Applications', group: 'Admissions', module: 'admissions', action: 'create', legacyKey: 'admissions.manage' },
  { key: 'admissions.edit', label: 'Edit Admission Applications', group: 'Admissions', module: 'admissions', action: 'edit', legacyKey: 'admissions.manage' },
  { key: 'admissions.documents.verify', label: 'Verify / Reject Admission Documents', group: 'Admissions', module: 'admissions', action: 'verify', legacyKey: 'admissions.manage' },
  { key: 'admissions.approve', label: 'Approve Admissions & Enroll Student', group: 'Admissions', module: 'admissions', action: 'approve', legacyKey: 'admissions.manage' },
  { key: 'admissions.reject', label: 'Reject / Hold Admissions', group: 'Admissions', module: 'admissions', action: 'delete', legacyKey: 'admissions.manage' },
  { key: 'admissions.transfer', label: 'Issue TC & Cross-School Transfers', group: 'Admissions', module: 'admissions', action: 'manage', legacyKey: 'admissions.manage' },
  { key: 'certificates.issue', label: 'Issue Certificates (TC, Migration, Character, Bonafide, Study)', group: 'Admissions', module: 'admissions', action: 'manage', legacyKey: 'admissions.manage' },
  { key: 'admissions.manage', label: 'Full Admissions & Certificates Control', group: 'Admissions', module: 'admissions', action: 'manage', legacyKey: 'admissions.manage' },

  // Attendance & Leaves
  { key: 'attendance.view', label: 'View Student & Staff Attendance', group: 'Attendance', module: 'attendance', action: 'view', legacyKey: 'attendance.manage' },
  { key: 'attendance.mark', label: 'Mark Daily Attendance', group: 'Attendance', module: 'attendance', action: 'create', legacyKey: 'attendance.manage' },
  { key: 'attendance.edit', label: 'Correct Attendance Entries', group: 'Attendance', module: 'attendance', action: 'edit', legacyKey: 'attendance.manage' },
  { key: 'attendance.leaves.approve', label: 'Approve / Reject Leave Requests', group: 'Attendance', module: 'leaves', action: 'approve', legacyKey: 'attendance.manage' },
  { key: 'attendance.export', label: 'Export Attendance Reports', group: 'Attendance', module: 'attendance', action: 'export', legacyKey: 'attendance.manage' },
  { key: 'attendance.manage', label: 'Full Attendance & Leave Management', group: 'Attendance', module: 'attendance', action: 'manage', legacyKey: 'attendance.manage' },

  // Timetable
  { key: 'timetable.view', label: 'View Class & Teacher Timetables', group: 'Timetable', module: 'academics', action: 'view', legacyKey: 'timetable.manage' },
  { key: 'timetable.create', label: 'Create Timetable Slots & Periods', group: 'Timetable', module: 'academics', action: 'create', legacyKey: 'timetable.manage' },
  { key: 'timetable.edit', label: 'Assign Substitute Teachers', group: 'Timetable', module: 'academics', action: 'edit', legacyKey: 'timetable.manage' },
  { key: 'timetable.delete', label: 'Remove Timetable Slots', group: 'Timetable', module: 'academics', action: 'delete', legacyKey: 'timetable.manage' },
  { key: 'timetable.manage', label: 'Full Timetable Management', group: 'Timetable', module: 'academics', action: 'manage', legacyKey: 'timetable.manage' },

  // Examinations
  { key: 'exams.view', label: 'View Exams, Schedules & Results', group: 'Examinations', module: 'academics', action: 'view', legacyKey: 'exams.manage' },
  { key: 'exams.create', label: 'Create Exam Terms & Schedules', group: 'Examinations', module: 'academics', action: 'create', legacyKey: 'exams.manage' },
  { key: 'exams.marks.enter', label: 'Enter Subject Marks', group: 'Examinations', module: 'academics', action: 'edit', legacyKey: 'exams.manage' },
  { key: 'exams.marks.verify', label: 'Verify & Lock Subject Marks', group: 'Examinations', module: 'academics', action: 'verify', legacyKey: 'exams.manage' },
  { key: 'exams.publish', label: 'Publish Examination Results', group: 'Examinations', module: 'academics', action: 'approve', legacyKey: 'exams.manage' },
  { key: 'exams.export', label: 'Export Marksheets & Report Cards', group: 'Examinations', module: 'academics', action: 'export', legacyKey: 'exams.manage' },
  { key: 'exams.manage', label: 'Full Examinations & Results Control', group: 'Examinations', module: 'academics', action: 'manage', legacyKey: 'exams.manage' },

  // Finance & Payroll
  { key: 'finance.view', label: 'View Fee Structures, Dues & Daybook', group: 'Finance', module: 'fees', action: 'view', legacyKey: 'fees.manage' },
  { key: 'finance.fees.collect', label: 'Collect Student Fees & Issue Receipts', group: 'Finance', module: 'fees', action: 'create', legacyKey: 'fees.manage' },
  { key: 'finance.fees.refund', label: 'Process Fee Refunds & Adjustments', group: 'Finance', module: 'fees', action: 'delete', legacyKey: 'fees.manage' },
  { key: 'finance.expenses.create', label: 'Record School Expenses', group: 'Finance', module: 'fees', action: 'create', legacyKey: 'fees.manage' },
  { key: 'finance.expenses.approve', label: 'Approve / Delete Expenses', group: 'Finance', module: 'fees', action: 'approve', legacyKey: 'fees.manage' },
  { key: 'finance.payroll.verify', label: 'Create & Verify Staff Salary Slips', group: 'Finance', module: 'salary_slips', action: 'approve', legacyKey: 'fees.manage' },
  { key: 'finance.reports.view', label: 'View & Export Financial Reports', group: 'Finance', module: 'fees', action: 'export', legacyKey: 'fees.manage' },
  { key: 'fees.manage', label: 'Full Finance, Fees & Payroll Control', group: 'Finance', module: 'fees', action: 'manage', legacyKey: 'fees.manage' },

  // Communication
  { key: 'communication.view', label: 'View Notices & Events', group: 'Communication', module: 'notifications', action: 'view', legacyKey: 'communication.manage' },
  { key: 'communication.create', label: 'Publish Notices & Templates', group: 'Communication', module: 'notifications', action: 'create', legacyKey: 'communication.manage' },
  { key: 'communication.manage', label: 'Full Communication Control', group: 'Communication', module: 'notifications', action: 'manage', legacyKey: 'communication.manage' },

  // Transport
  { key: 'transport.view', label: 'View Bus Routes & Assignments', group: 'Transport', module: 'transport', action: 'view', legacyKey: 'transport.manage' },
  { key: 'transport.routes.manage', label: 'Manage Routes & Stops', group: 'Transport', module: 'transport', action: 'edit', legacyKey: 'transport.manage' },
  { key: 'transport.vehicles.manage', label: 'Manage Buses & Maintenance', group: 'Transport', module: 'transport', action: 'manage', legacyKey: 'transport.manage' },
  { key: 'transport.fuel.manage', label: 'Record Bus Fuel Entries', group: 'Transport', module: 'transport', action: 'create', legacyKey: 'transport.manage' },
  { key: 'transport.drivers.manage', label: 'Assign Drivers & Attendants', group: 'Transport', module: 'transport', action: 'edit', legacyKey: 'transport.manage' },
  { key: 'transport.reports.view', label: 'View Transport & Mileage Reports', group: 'Transport', module: 'transport', action: 'export', legacyKey: 'transport.manage' },
  { key: 'transport.manage', label: 'Full Transport Management', group: 'Transport', module: 'transport', action: 'manage', legacyKey: 'transport.manage' },

  // Library
  { key: 'library.view', label: 'View Library Catalog & Issues', group: 'Library', module: 'library', action: 'view', legacyKey: 'extras.manage' },
  { key: 'library.books.create', label: 'Add Library Books', group: 'Library', module: 'library', action: 'create', legacyKey: 'extras.manage' },
  { key: 'library.books.edit', label: 'Edit Library Books', group: 'Library', module: 'library', action: 'edit', legacyKey: 'extras.manage' },
  { key: 'library.books.delete', label: 'Remove Library Books', group: 'Library', module: 'library', action: 'delete', legacyKey: 'extras.manage' },
  { key: 'library.issue', label: 'Issue Books to Students/Staff', group: 'Library', module: 'library', action: 'create', legacyKey: 'extras.manage' },
  { key: 'library.return', label: 'Accept Returned Books', group: 'Library', module: 'library', action: 'edit', legacyKey: 'extras.manage' },
  { key: 'library.fines.manage', label: 'Manage Overdue Library Fines', group: 'Library', module: 'library', action: 'manage', legacyKey: 'extras.manage' },
  { key: 'library.reports.view', label: 'View Library Stock Reports', group: 'Library', module: 'library', action: 'export', legacyKey: 'extras.manage' },

  // Inventory, Labs, Sports, Reception, Bookstore
  { key: 'inventory.view', label: 'View Inventory Stock', group: 'Inventory', module: 'inventory', action: 'view', legacyKey: 'extras.manage' },
  { key: 'inventory.adjust', label: 'Adjust Stock In/Out', group: 'Inventory', module: 'inventory', action: 'edit', legacyKey: 'extras.manage' },
  { key: 'inventory.manage', label: 'Full Inventory Control', group: 'Inventory', module: 'inventory', action: 'manage', legacyKey: 'extras.manage' },
  { key: 'labs.view', label: 'View Laboratory Workspace', group: 'Laboratories', module: 'labs', action: 'view', legacyKey: 'extras.manage' },
  { key: 'labs.manage', label: 'Manage Lab Inventory & Sessions', group: 'Laboratories', module: 'labs', action: 'manage', legacyKey: 'extras.manage' },
  { key: 'sports.view', label: 'View Sports Equipment & Events', group: 'Sports', module: 'sports', action: 'view', legacyKey: 'extras.manage' },
  { key: 'sports.manage', label: 'Manage Sports Department', group: 'Sports', module: 'sports', action: 'manage', legacyKey: 'extras.manage' },
  { key: 'reception.view', label: 'View Visitors & Gate Passes', group: 'Reception', module: 'reception', action: 'view', legacyKey: 'extras.manage' },
  { key: 'reception.manage', label: 'Manage Reception & Visitor Desk', group: 'Reception', module: 'reception', action: 'manage', legacyKey: 'extras.manage' },
  { key: 'bookstore.view', label: 'View Bookstore Stock & Sales', group: 'Bookstore', module: 'bookstore', action: 'view', legacyKey: 'extras.manage' },
  { key: 'bookstore.manage', label: 'Manage Bookstore Department', group: 'Bookstore', module: 'bookstore', action: 'manage', legacyKey: 'extras.manage' },
  { key: 'extras.manage', label: 'Full Campus Extras Management', group: 'Operations', module: null, action: 'manage', legacyKey: 'extras.manage' },

  // CMS & Reports
  { key: 'cms.view', label: 'View School Website CMS', group: 'Website CMS', module: 'custom_website', action: 'view', legacyKey: 'cms.manage' },
  { key: 'cms.manage', label: 'Manage School Website CMS', group: 'Website CMS', module: 'custom_website', action: 'manage', legacyKey: 'cms.manage' },
  { key: 'reports.view', label: 'View Analytics & Audit Trail', group: 'Reports', module: null, action: 'view', legacyKey: 'reports.view' },
  { key: 'reports.export', label: 'Export CSV & PDF Reports', group: 'Reports', module: null, action: 'export', legacyKey: 'reports.view' },

  // Settings, Security & RBAC
  { key: 'settings.view', label: 'View School Settings', group: 'Settings & RBAC', module: null, action: 'view', legacyKey: 'settings.manage' },
  { key: 'settings.manage', label: 'Manage School Settings & Permissions', group: 'Settings & RBAC', module: null, action: 'manage', legacyKey: 'settings.manage' },
  { key: 'rbac.roles.manage', label: 'Create & Edit Custom Roles', group: 'Settings & RBAC', module: 'custom_roles', action: 'manage', legacyKey: 'settings.manage' },
  { key: 'rbac.verify_admin', label: 'Verify New School Admin Assignments (Principal)', group: 'Settings & RBAC', module: null, action: 'approve', legacyKey: 'rbac.verify_admin' },
  { key: 'security.login_history.view', label: 'View Login History & Devices', group: 'Security', module: null, action: 'view', legacyKey: 'settings.manage' },
  { key: 'security.sessions.manage', label: 'Revoke Active Sessions & Suspend Accounts', group: 'Security', module: null, action: 'manage', legacyKey: 'settings.manage' },
];

export const ALL_PERMISSION_KEYS = ADMIN_PERMISSION_CATALOG.map((p) => p.key);
export const ALL_GRANULAR_PERMISSION_KEYS = GRANULAR_PERMISSION_CATALOG.map((p) => p.key);

const LEGACY_TO_GRANULAR_CHILDREN = new Map();
for (const entry of GRANULAR_PERMISSION_CATALOG) {
  if (!entry.legacyKey) continue;
  if (!LEGACY_TO_GRANULAR_CHILDREN.has(entry.legacyKey)) {
    LEGACY_TO_GRANULAR_CHILDREN.set(entry.legacyKey, []);
  }
  LEGACY_TO_GRANULAR_CHILDREN.get(entry.legacyKey).push(entry.key);
}

const GRANULAR_TO_LEGACY_KEY = new Map(
  GRANULAR_PERMISSION_CATALOG.map((entry) => [entry.key, entry.legacyKey])
);

export const DEFAULT_ROLE_PERMISSIONS = {
  admin: Object.fromEntries(ALL_GRANULAR_PERMISSION_KEYS.map((k) => [k, k !== 'rbac.verify_admin'])),
  principal: {
    'dashboard.view': true,
    'academics.view': true,
    'academics.manage': true,
    'people.view': true,
    'admissions.view': true,
    'admissions.approve': true,
    'admissions.reject': true,
    'admissions.transfer': true,
    'certificates.issue': true,
    'attendance.view': true,
    'attendance.leaves.approve': true,
    'exams.view': true,
    'exams.publish': true,
    'finance.view': true,
    'finance.payroll.verify': true,
    'finance.expenses.approve': true,
    'finance.reports.view': true,
    'communication.view': true,
    'communication.create': true,
    'reports.view': true,
    'reports.export': true,
    'rbac.verify_admin': true,
    'security.login_history.view': true,
  },
  teacher: {
    'dashboard.view': true,
    'academics.view': true,
    'attendance.view': true,
    'attendance.mark': true,
    'attendance.manage': true,
    'exams.view': true,
    'exams.marks.enter': true,
    'exams.manage': true,
    'communication.view': true,
    'communication.create': true,
    'communication.manage': true,
    'reports.view': true,
  },
  accountant: {
    'dashboard.view': true,
    'finance.view': true,
    'finance.fees.collect': true,
    'finance.fees.refund': true,
    'finance.expenses.create': true,
    'finance.reports.view': true,
    'fees.manage': true,
    'reports.view': true,
    'reports.export': true,
  },
  clerk: {
    'dashboard.view': true,
    'people.view': true,
    'people.create': true,
    'people.edit': true,
    'people.manage': true,
    'admissions.view': true,
    'admissions.create': true,
    'admissions.edit': true,
    'admissions.manage': true,
    'reception.view': true,
    'reception.manage': true,
  },
  admission_officer: {
    'dashboard.view': true,
    'admissions.view': true,
    'admissions.create': true,
    'admissions.edit': true,
    'admissions.documents.verify': true,
    'admissions.approve': true,
    'admissions.reject': true,
    'admissions.transfer': true,
    'certificates.issue': true,
  },
  librarian: {
    'dashboard.view': true,
    'library.view': true,
    'library.books.create': true,
    'library.books.edit': true,
    'library.books.delete': true,
    'library.issue': true,
    'library.return': true,
    'library.fines.manage': true,
    'library.reports.view': true,
  },
  student: {},
  parent: {},
  guard: { 'reception.view': true },
  driver: { 'transport.view': true },
};

export const ROLE_CREATION_TEMPLATES = [
  { code: 'principal', name: 'Principal', description: 'Verify salaries, leaves, admissions, and new admins.', departmentCode: 'administration' },
  { code: 'vice_principal', name: 'Vice Principal', description: 'Academic supervision, timetable, and exam coordination.', departmentCode: 'administration' },
  { code: 'admission_officer', name: 'Admission Officer', description: 'Manage enquiries, applications, document verification, and approvals.', departmentCode: 'admission' },
  { code: 'reception_manager', name: 'Reception Manager', description: 'Front-desk visitor passes, enquiries, and parent inquiries.', departmentCode: 'admission' },
  { code: 'senior_accountant', name: 'Senior Accountant', description: 'Full fee collection, refunds, expenses, and payroll.', departmentCode: 'accounts' },
  { code: 'junior_accountant', name: 'Junior Accountant', description: 'Daily fee collection and receipt issuance.', departmentCode: 'accounts' },
  { code: 'head_librarian', name: 'Head Librarian', description: 'Full library catalog, issue/return, fines, and stock reports.', departmentCode: 'library' },
  { code: 'assistant_librarian', name: 'Assistant Librarian', description: 'Daily book issue and return counter operations.', departmentCode: 'library' },
  { code: 'transport_manager', name: 'Transport Manager', description: 'Buses, routes, fuel logs, drivers, and transport fees.', departmentCode: 'transport' },
  { code: 'sports_coordinator', name: 'Sports Coordinator', description: 'Sports equipment inventory, events, and student teams.', departmentCode: 'sports' },
  { code: 'lab_assistant', name: 'Lab Assistant', description: 'Physics, Chemistry, Biology, or Computer lab stock and usage.', departmentCode: 'labs' },
  { code: 'bookstore_keeper', name: 'Bookstore Keeper', description: 'Class-wise books, stationery stock, and student sales.', departmentCode: 'bookstore' },
  { code: 'exam_controller', name: 'Examination Controller', description: 'Exam schedules, marks verification, and report cards.', departmentCode: 'academics' },
];

const maxScope = (a, b) => {
  if (!a) return b || 'school';
  if (!b) return a || 'school';
  return (SCOPE_RANK[a] || 0) >= (SCOPE_RANK[b] || 0) ? a : b;
};

const applyLegacyAndGranularExpansion = (permMap, scopeMap) => {
  for (const [legacyKey, children] of LEGACY_TO_GRANULAR_CHILDREN.entries()) {
    if (permMap[legacyKey]) {
      const legacyScope = scopeMap[legacyKey] || 'school';
      for (const childKey of children) {
        if (permMap[childKey] !== false && !Object.hasOwn(permMap, `explicit:${childKey}`)) {
          permMap[childKey] = true;
          scopeMap[childKey] = maxScope(scopeMap[childKey], legacyScope);
        }
      }
    }
  }
  return permMap;
};

export const resolveUserRbacContext = async (
  { schoolId, userId = null, roles = ['admin'] },
  db = pool
) => {
  const effective = Object.fromEntries(ALL_GRANULAR_PERMISSION_KEYS.map((k) => [k, false]));
  const scopes = {};
  const departmentIds = new Set();
  const assignedRoles = [];

  if (!Array.isArray(roles) || roles.length === 0) {
    return { permissions: effective, scopes, departmentIds: [], assignedRoles };
  }

  let legacyOverrideRows = [];
  let customRoleRows = [];

  try {
    const legacyRes = await db.query(
      `SELECT role, permission_key, is_allowed
       FROM school_role_permissions
       WHERE school_id = $1 AND role = ANY($2::text[])`,
      [schoolId, roles]
    );
    legacyOverrideRows = legacyRes.rows;
  } catch {
    legacyOverrideRows = [];
  }

  try {
    if (userId) {
      const customRes = await db.query(
        `SELECT sr.id AS role_id, sr.code AS role_code, sr.name AS role_name,
                sr.department_id AS role_department_id, usra.department_id AS user_department_id,
                sr.base_role, grp.permission_key, grp.scope, grp.is_allowed
         FROM user_school_role_assignments usra
         JOIN school_roles sr ON sr.id = usra.role_id AND sr.school_id = usra.school_id
         LEFT JOIN school_role_granular_permissions grp
           ON grp.role_id = sr.id AND grp.school_id = sr.school_id
         WHERE usra.school_id = $1
           AND usra.user_id = $2
           AND usra.is_active = TRUE
           AND sr.is_active = TRUE
           AND (usra.principal_verified = TRUE OR sr.code <> 'admin')`,
        [schoolId, userId]
      );
      customRoleRows = customRes.rows;
    }

    // Also include system role_id overrides from school_roles matching roles array
    const sysRes = await db.query(
      `SELECT sr.id AS role_id, sr.code AS role_code, sr.name AS role_name,
              sr.department_id AS role_department_id, NULL::int AS user_department_id,
              sr.base_role, grp.permission_key, grp.scope, grp.is_allowed
       FROM school_roles sr
       JOIN school_role_granular_permissions grp
         ON grp.role_id = sr.id AND grp.school_id = sr.school_id
       WHERE sr.school_id = $1 AND sr.code = ANY($2::text[]) AND sr.is_active = TRUE`,
      [schoolId, roles]
    );
    for (const row of sysRes.rows) {
      if (!customRoleRows.some((c) => c.role_id === row.role_id && c.permission_key === row.permission_key)) {
        customRoleRows.push(row);
      }
    }
  } catch {
    // Migration 039 tables might not exist in isolated unit-test fake DB stubs; gracefully ignore
    customRoleRows = [];
  }

  const seenRoleCodes = new Set();

  for (const role of roles) {
    const rolePermMap = {};
    const roleScopeMap = {};
    const baseDefaults = DEFAULT_ROLE_PERMISSIONS[role] || {};

    for (const key of ALL_GRANULAR_PERMISSION_KEYS) {
      if (role === 'admin') {
        rolePermMap[key] = key !== 'rbac.verify_admin';
        if (rolePermMap[key]) roleScopeMap[key] = 'school';
      } else {
        rolePermMap[key] = Boolean(baseDefaults[key]);
        if (rolePermMap[key]) {
          roleScopeMap[key] = role === 'teacher' && key !== 'dashboard.view' ? 'assigned_class' : 'school';
        }
      }
    }

    // Apply legacy role permission overrides
    for (const row of legacyOverrideRows) {
      if (row.role === role) {
        rolePermMap[row.permission_key] = Boolean(row.is_allowed);
        rolePermMap[`explicit:${row.permission_key}`] = true;
        if (row.is_allowed) {
          roleScopeMap[row.permission_key] = roleScopeMap[row.permission_key] || 'school';
        }
      }
    }

    // Apply DB custom role granular overrides & department scopes
    for (const row of customRoleRows) {
      if (row.role_code === role || row.base_role === role) {
        if (!seenRoleCodes.has(row.role_code)) {
          seenRoleCodes.add(row.role_code);
          assignedRoles.push({
            id: row.role_id,
            code: row.role_code,
            name: row.role_name,
            departmentId: row.user_department_id || row.role_department_id || null,
          });
        }
        const deptId = row.user_department_id || row.role_department_id;
        if (deptId) departmentIds.add(Number(deptId));
        if (row.permission_key) {
          rolePermMap[row.permission_key] = Boolean(row.is_allowed);
          rolePermMap[`explicit:${row.permission_key}`] = true;
          if (row.is_allowed) {
            roleScopeMap[row.permission_key] = row.scope || 'school';
          }
        }
      }
    }

    applyLegacyAndGranularExpansion(rolePermMap, roleScopeMap);

    if (role === 'admin') {
      rolePermMap['settings.manage'] = true;
      rolePermMap['settings.view'] = true;
      rolePermMap['rbac.roles.manage'] = true;
      roleScopeMap['settings.manage'] = 'school';
    }

    // Merge into effective permission & max scope union
    for (const key of ALL_GRANULAR_PERMISSION_KEYS) {
      if (rolePermMap[key]) {
        effective[key] = true;
        scopes[key] = maxScope(scopes[key], roleScopeMap[key] || 'school');
      }
    }
  }

  return {
    permissions: effective,
    scopes,
    departmentIds: [...departmentIds],
    assignedRoles,
  };
};

export const getEffectivePermissionsForRoles = async (
  { schoolId, userId = null, roles = ['admin'] },
  db = pool
) => {
  const { permissions } = await resolveUserRbacContext({ schoolId, userId, roles }, db);
  return permissions;
};

const attachRbacIfNeeded = async (req, deps) => {
  if (!req.schoolPermissions) {
    if (deps.resolveUserRbacContext) {
      const ctx = await deps.resolveUserRbacContext({
        schoolId: req.schoolId,
        userId: req.user.id,
        roles: req.schoolRoles || [],
      });
      req.schoolPermissions = ctx.permissions;
      req.permissionScopes = ctx.scopes;
      req.userDepartmentIds = ctx.departmentIds;
      req.assignedSchoolRoles = ctx.assignedRoles;
    } else {
      req.schoolPermissions = await deps.getEffectivePermissionsForRoles({
        schoolId: req.schoolId,
        userId: req.user.id,
        roles: req.schoolRoles || [],
      });
      req.permissionScopes = {};
      req.userDepartmentIds = [];
    }
  }
};

export const createRequireAnyPermission = (
  deps = { getEffectivePermissionsForRoles, resolveUserRbacContext }
) => {
  return (...permissionKeys) => {
    const keys = permissionKeys.flat().filter(Boolean);
    return async (req, _res, next) => {
      if (!req.user || !req.schoolId) {
        throw new ApiError(401, 'Authentication and school context required');
      }
      await attachRbacIfNeeded(req, deps);

      const matched = keys.filter((key) => {
        if (req.schoolPermissions?.[key]) return true;
        const legacy = GRANULAR_TO_LEGACY_KEY.get(key);
        return Boolean(legacy && req.schoolPermissions?.[legacy]);
      });

      if (matched.length === 0) {
        throw new ApiError(
          403,
          `Missing required permission (${keys.join(' or ')}) for your role in this school`
        );
      }

      let resolvedScope = null;
      for (const k of matched) {
        resolvedScope = maxScope(resolvedScope, req.permissionScopes?.[k] || 'school');
      }
      req.activePermissionScope = resolvedScope || 'school';
      next();
    };
  };
};

export const requireAnyPermission = createRequireAnyPermission();

export const createRequirePermission = (
  deps = { getEffectivePermissionsForRoles, resolveUserRbacContext }
) => {
  const anyMw = createRequireAnyPermission(deps);
  return (permissionKey) => anyMw(permissionKey);
};

export const requirePermission = createRequirePermission();

export const assertRecordScope = ({
  req,
  permissionKey,
  recordOwnerUserId = null,
  recordDepartmentId = null,
  recordClassId = null,
  assignedClassIds = [],
}) => {
  const scope = req.permissionScopes?.[permissionKey] || req.activePermissionScope || 'school';
  if (scope === 'school') return true;
  if (scope === 'own') {
    if (recordOwnerUserId && Number(recordOwnerUserId) === Number(req.user?.id)) return true;
    throw new ApiError(403, 'Access restricted to your own records');
  }
  if (scope === 'department') {
    if (
      recordDepartmentId &&
      Array.isArray(req.userDepartmentIds) &&
      req.userDepartmentIds.includes(Number(recordDepartmentId))
    ) {
      return true;
    }
    throw new ApiError(403, 'Access restricted to your assigned department');
  }
  if (scope === 'assigned_class') {
    if (
      recordClassId &&
      Array.isArray(assignedClassIds) &&
      assignedClassIds.map(Number).includes(Number(recordClassId))
    ) {
      return true;
    }
    throw new ApiError(403, 'Access restricted to your assigned classes');
  }
  return false;
};

export const ensureSchoolRbacSeeded = async (schoolId, db = pool) => {
  if (!schoolId) return;
  await db.query(
    `INSERT INTO school_departments (school_id, code, name, description, is_system)
     VALUES
       ($1, 'administration', 'Administration', 'Principal and School Administration', TRUE),
       ($1, 'academics', 'Academics & Examinations', 'Teaching faculty, timetable, and exam coordination', TRUE),
       ($1, 'admission', 'Admission & Reception', 'Enquiries, applications, and front desk', TRUE),
       ($1, 'accounts', 'Accounts & Finance', 'Fees, expenses, and payroll', TRUE),
       ($1, 'library', 'Library', 'Book catalog, circulation, and fines', TRUE),
       ($1, 'bookstore', 'Bookstore & Stationery', 'Book sales and uniform inventory', TRUE),
       ($1, 'transport', 'Transport & Fleet', 'Routes, buses, drivers, and fuel', TRUE),
       ($1, 'sports', 'Sports & Athletics', 'Equipment and athletic events', TRUE),
       ($1, 'labs', 'Laboratories', 'Physics, Chemistry, Biology, and Computer labs', TRUE)
     ON CONFLICT (school_id, code) DO NOTHING`,
    [schoolId]
  );

  await db.query(
    `INSERT INTO school_roles (school_id, code, name, description, base_role, is_system)
     VALUES
       ($1, 'admin', 'School Admin', 'Full access to all features enabled by the school plan.', 'admin', TRUE),
       ($1, 'principal', 'Principal', 'Academic head with salary, leave, admission, and admin verification authority.', 'principal', TRUE),
       ($1, 'teacher', 'Teacher', 'Class attendance, homework, and marks entry for assigned classes.', 'teacher', TRUE),
       ($1, 'clerk', 'Office Clerk', 'Admissions intake and campus office support.', 'clerk', TRUE),
       ($1, 'accountant', 'Accountant', 'Fee collection, expenses, and financial reporting.', 'accountant', TRUE),
       ($1, 'librarian', 'Librarian', 'Library catalog, book issue/return, and fines.', 'librarian', TRUE),
       ($1, 'admission_officer', 'Admission Officer', 'Enquiries, applications, document verification, admission approvals, and certificates.', 'admission_officer', TRUE)
     ON CONFLICT (school_id, code) DO NOTHING`,
    [schoolId]
  );
};
