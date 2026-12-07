import { apiRequest, getAccessToken } from './client.js';

const qs = (params = {}) => {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') sp.set(k, String(v));
  });
  const str = sp.toString();
  return str ? `?${str}` : '';
};

export const adminErpApi = {
  // Phase 0: Session Meta, Dashboard, Support Tickets
  getSessionMeta: (schoolId) => apiRequest(`/schools/${schoolId}/admin/session-meta`),
  getDashboard: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/dashboard${qs(params)}`),
  getSupportTickets: (schoolId) => apiRequest(`/schools/${schoolId}/admin/support-tickets`),
  createSupportTicket: (schoolId, body) =>
    apiRequest(`/schools/${schoolId}/admin/support-tickets`, { method: 'POST', body: JSON.stringify(body) }),

  // Academic Structure & Calendar
  listAcademicYears: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/setup/academic-years${qs(params)}`),
  createAcademicYear: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/setup/academic-years`, { method: 'POST', body: JSON.stringify(body) }),
  updateAcademicYear: (schoolId, id, body) => apiRequest(`/schools/${schoolId}/admin/erp/setup/academic-years/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  listClasses: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/setup/classes${qs(params)}`),
  createClass: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/setup/classes`, { method: 'POST', body: JSON.stringify(body) }),
  updateClass: (schoolId, id, body) => apiRequest(`/schools/${schoolId}/admin/erp/setup/classes/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  reorderClasses: (schoolId, orderedIds) => apiRequest(`/schools/${schoolId}/admin/erp/setup/classes/reorder`, { method: 'PATCH', body: JSON.stringify({ orderedIds }) }),
  deleteClass: (schoolId, id) => apiRequest(`/schools/${schoolId}/admin/erp/setup/classes/${id}`, { method: 'DELETE' }),
  listSections: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/setup/sections${qs(params)}`),
  createSection: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/setup/sections`, { method: 'POST', body: JSON.stringify(body) }),
  updateSection: (schoolId, id, body) => apiRequest(`/schools/${schoolId}/admin/erp/setup/sections/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  reorderSections: (schoolId, classId, orderedIds) => apiRequest(`/schools/${schoolId}/admin/erp/setup/sections/reorder`, { method: 'PATCH', body: JSON.stringify({ classId, orderedIds }) }),
  deleteSection: (schoolId, id) => apiRequest(`/schools/${schoolId}/admin/erp/setup/sections/${id}`, { method: 'DELETE' }),
  listSubjects: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/setup/subjects${qs(params)}`),
  createSubject: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/setup/subjects`, { method: 'POST', body: JSON.stringify(body) }),
  deleteSubject: (schoolId, id) => apiRequest(`/schools/${schoolId}/admin/erp/setup/subjects/${id}`, { method: 'DELETE' }),
  listClassSubjects: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/setup/class-subjects${qs(params)}`),
  upsertClassSubject: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/setup/class-subjects`, { method: 'POST', body: JSON.stringify(body) }),
  deleteClassSubject: (schoolId, id) => apiRequest(`/schools/${schoolId}/admin/erp/setup/class-subjects/${id}`, { method: 'DELETE' }),
  listGradingScales: (schoolId) => apiRequest(`/schools/${schoolId}/admin/erp/setup/grading-scales`),
  createGradingScale: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/setup/grading-scales`, { method: 'POST', body: JSON.stringify(body) }),
  deleteGradingScale: (schoolId, id) => apiRequest(`/schools/${schoolId}/admin/erp/setup/grading-scales/${id}`, { method: 'DELETE' }),
  getWorkingDays: (schoolId) => apiRequest(`/schools/${schoolId}/admin/erp/setup/working-days`),
  updateWorkingDays: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/setup/working-days`, { method: 'PUT', body: JSON.stringify(body) }),
  listHolidays: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/setup/holidays${qs(params)}`),
  createHoliday: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/setup/holidays`, { method: 'POST', body: JSON.stringify(body) }),
  deleteHoliday: (schoolId, id) => apiRequest(`/schools/${schoolId}/admin/erp/setup/holidays/${id}`, { method: 'DELETE' }),

  // Phase 2: People
  listStudents: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/students${qs(params)}`),
  createStudent: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/people/students`, { method: 'POST', body: JSON.stringify(body) }),
  updateStudent: (schoolId, id, body) => apiRequest(`/schools/${schoolId}/admin/students/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  listTeachers: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/teachers${qs(params)}`),
  createTeacher: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/people/teachers`, { method: 'POST', body: JSON.stringify(body) }),
  updateTeacher: (schoolId, id, body) => apiRequest(`/schools/${schoolId}/admin/teachers/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  listStaff: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/staff${qs(params)}`),
  createStaff: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/people/staff`, { method: 'POST', body: JSON.stringify(body) }),
  updateStaff: (schoolId, id, body) => apiRequest(`/schools/${schoolId}/admin/staff/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  listParents: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/people/parents${qs(params)}`),
  createParent: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/people/parents`, { method: 'POST', body: JSON.stringify(body) }),
  linkParentStudent: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/people/parents/link-student`, { method: 'POST', body: JSON.stringify(body) }),
  unlinkParentStudent: (schoolId, parentId, studentId) => apiRequest(`/schools/${schoolId}/admin/erp/people/parents/${parentId}/students/${studentId}`, { method: 'DELETE' }),
  listMembers: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/people/members${qs(params)}`),
  toggleMemberRole: (schoolId, userId, body) => apiRequest(`/schools/${schoolId}/admin/members/${userId}/roles`, { method: 'PATCH', body: JSON.stringify(body) }),
  resetUserCredential: (schoolId, userId) => apiRequest(`/schools/${schoolId}/admin/erp/people/users/${userId}/reset-credential`, { method: 'POST' }),
  bulkImportPeople: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/people/bulk-import`, { method: 'POST', body: JSON.stringify(body) }),
  signMediaUpload: (schoolId, folder = 'students') =>
    apiRequest(`/schools/${schoolId}/admin/erp/media/sign-upload`, {
      method: 'POST',
      body: JSON.stringify({ folder }),
    }),
  uploadMediaFile: async (schoolId, folder, file) => {
    const token = getAccessToken();
    const base = import.meta.env.VITE_API_BASE_URL || '/api/v1';
    const headers = {
      'Content-Type': file.type || 'image/png',
      'X-Upload-Folder': folder,
      'X-File-Name': file.name || 'upload.png',
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${base}/schools/${schoolId}/admin/erp/media/upload`, {
      method: 'POST',
      headers,
      credentials: 'include',
      body: await file.arrayBuffer(),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json?.message || `Upload failed (${res.status})`);
    return json;
  },

  // Phase 3 / Admissions & Certificates
  listEnquiries: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/lifecycle/enquiries${qs(params)}`),
  createEnquiry: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/lifecycle/enquiries`, { method: 'POST', body: JSON.stringify(body) }),
  updateEnquiry: (schoolId, id, body) => apiRequest(`/schools/${schoolId}/admin/erp/lifecycle/enquiries/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteEnquiry: (schoolId, id) => apiRequest(`/schools/${schoolId}/admin/erp/lifecycle/enquiries/${id}`, { method: 'DELETE' }),
  convertEnquiry: (schoolId, id, body) => apiRequest(`/schools/${schoolId}/admin/erp/lifecycle/enquiries/${id}/convert`, { method: 'POST', body: JSON.stringify(body) }),
  getDocumentPolicies: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/lifecycle/document-policies${qs(params)}`),
  upsertDocumentPolicy: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/lifecycle/document-policies`, { method: 'PUT', body: JSON.stringify(body) }),
  listApplications: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/lifecycle/applications${qs(params)}`),
  getApplicationDetail: (schoolId, appId) => apiRequest(`/schools/${schoolId}/admin/erp/lifecycle/applications/${appId}`),
  createApplication: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/lifecycle/applications`, { method: 'POST', body: JSON.stringify(body) }),
  updateApplication: (schoolId, appId, body) => apiRequest(`/schools/${schoolId}/admin/erp/lifecycle/applications/${appId}`, { method: 'PATCH', body: JSON.stringify(body) }),
  sendParentOtp: (schoolId, appId) => apiRequest(`/schools/${schoolId}/admin/erp/lifecycle/applications/${appId}/send-parent-otp`, { method: 'POST' }),
  verifyParentOtp: (schoolId, appId, otp) => apiRequest(`/schools/${schoolId}/admin/erp/lifecycle/applications/${appId}/verify-parent-otp`, { method: 'POST', body: JSON.stringify({ otp }) }),
  signAdmissionDocUpload: (schoolId, appId, documentCode) =>
    apiRequest(`/schools/${schoolId}/admin/erp/lifecycle/applications/${appId}/documents/sign-upload`, {
      method: 'POST',
      body: JSON.stringify({ documentCode }),
    }),
  uploadAdmissionDocBinary: async (schoolId, appId, { documentCode, documentLabel, file }) => {
    const token = getAccessToken();
    const base = import.meta.env.VITE_API_BASE_URL || '/api/v1';
    const headers = {
      'Content-Type': file.type || 'application/pdf',
      'X-Document-Code': documentCode,
      'X-Document-Label': documentLabel || documentCode,
      'X-File-Name': file.name || `${documentCode}.pdf`,
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${base}/schools/${schoolId}/admin/erp/lifecycle/applications/${appId}/documents/upload`, {
      method: 'POST',
      headers,
      credentials: 'include',
      body: await file.arrayBuffer(),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json?.message || `Document upload failed (${res.status})`);
    return json;
  },
  registerAdmissionDoc: (schoolId, appId, body) =>
    apiRequest(`/schools/${schoolId}/admin/erp/lifecycle/applications/${appId}/documents/register`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  verifyAdmissionDoc: (schoolId, docId, body) =>
    apiRequest(`/schools/${schoolId}/admin/erp/lifecycle/documents/${docId}/verify`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  getAdmissionDocSignedUrl: (schoolId, docId) =>
    apiRequest(`/schools/${schoolId}/admin/erp/lifecycle/documents/${docId}/signed-url`),
  admitApplication: (schoolId, appId, body) => apiRequest(`/schools/${schoolId}/admin/erp/lifecycle/applications/${appId}/admit`, { method: 'POST', body: JSON.stringify(body) }),
  rejectApplication: (schoolId, appId, reason) => apiRequest(`/schools/${schoolId}/admin/erp/lifecycle/applications/${appId}/reject`, { method: 'POST', body: JSON.stringify({ rejectionReason: reason }) }),
  promoteStudents: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/lifecycle/promote`, { method: 'POST', body: JSON.stringify(body) }),
  listCertificates: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/lifecycle/certificates${qs(params)}`),
  issueCertificate: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/lifecycle/certificates`, { method: 'POST', body: JSON.stringify(body) }),
  listTransferCertificates: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/lifecycle/transfer-certificates${qs(params)}`),
  issueTransferCertificate: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/lifecycle/transfer-certificates`, { method: 'POST', body: JSON.stringify(body) }),
  listTransfers: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/lifecycle/transfers${qs(params)}`),
  initiateTransfer: (schoolId, body) => apiRequest(`/schools/${schoolId}/transfers/initiate`, { method: 'POST', body: JSON.stringify(body) }),

  // Phase 4: Attendance & Leaves
  getStudentRoll: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/attendance/students${qs(params)}`),
  saveStudentRoll: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/attendance/students/bulk`, { method: 'POST', body: JSON.stringify(body) }),
  getEmployeeRoll: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/attendance/employees${qs(params)}`),
  saveEmployeeRoll: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/attendance/employees/bulk`, { method: 'POST', body: JSON.stringify(body) }),
  getAttendanceSummary: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/attendance/summary${qs(params)}`),
  listLeaves: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/attendance/leaves${qs(params)}`),
  reviewLeave: (schoolId, leaveId, body) => apiRequest(`/schools/${schoolId}/admin/erp/attendance/leaves/${leaveId}`, { method: 'PATCH', body: JSON.stringify(body) }),

  // Phase 5: Timetable
  listPeriods: (schoolId) => apiRequest(`/schools/${schoolId}/admin/erp/timetable/periods`),
  upsertPeriod: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/timetable/periods`, { method: 'POST', body: JSON.stringify(body) }),
  listTimetableSlots: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/timetable/slots${qs(params)}`),
  createTimetableSlot: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/timetable/slots`, { method: 'POST', body: JSON.stringify(body) }),
  deleteTimetableSlot: (schoolId, id) => apiRequest(`/schools/${schoolId}/admin/erp/timetable/slots/${id}`, { method: 'DELETE' }),
  listSubstitutes: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/timetable/substitutes${qs(params)}`),
  assignSubstitute: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/timetable/substitutes`, { method: 'POST', body: JSON.stringify(body) }),
  deleteSubstitute: (schoolId, id) => apiRequest(`/schools/${schoolId}/admin/erp/timetable/substitutes/${id}`, { method: 'DELETE' }),

  // Phase 6: Exams & Results
  listExams: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/exams/exams${qs(params)}`),
  createExam: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/exams/exams`, { method: 'POST', body: JSON.stringify(body) }),
  updateExamState: (schoolId, examId, body) => apiRequest(`/schools/${schoolId}/admin/erp/exams/exams/${examId}/state`, { method: 'PATCH', body: JSON.stringify(body) }),
  listExamSchedule: (schoolId, examId, params) => apiRequest(`/schools/${schoolId}/admin/erp/exams/exams/${examId}/schedule${qs(params)}`),
  saveExamSchedule: (schoolId, examId, body) => apiRequest(`/schools/${schoolId}/admin/erp/exams/exams/${examId}/schedule`, { method: 'POST', body: JSON.stringify(body) }),
  getMarksSheet: (schoolId, examId, params) => apiRequest(`/schools/${schoolId}/admin/erp/exams/exams/${examId}/marks-sheet${qs(params)}`),
  saveBulkMarks: (schoolId, examId, body) => apiRequest(`/schools/${schoolId}/admin/erp/exams/exams/${examId}/marks/bulk`, { method: 'POST', body: JSON.stringify(body) }),
  getExamResults: (schoolId, examId, params) => apiRequest(`/schools/${schoolId}/admin/erp/exams/exams/${examId}/results${qs(params)}`),

  // Phase 7: Fees, Payroll, Expenses & Daybook
  listFeeHeads: (schoolId) => apiRequest(`/schools/${schoolId}/admin/erp/finance/heads`),
  createFeeHead: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/finance/heads`, { method: 'POST', body: JSON.stringify(body) }),
  listFeeStructures: (schoolId) => apiRequest(`/schools/${schoolId}/admin/erp/finance/structures`),
  createFeeStructure: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/finance/structures`, { method: 'POST', body: JSON.stringify(body) }),
  generateInvoices: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/finance/invoices/generate`, { method: 'POST', body: JSON.stringify(body) }),
  listDues: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/finance/dues${qs(params)}`),
  adjustDue: (schoolId, feeId, body) => apiRequest(`/schools/${schoolId}/admin/erp/finance/dues/${feeId}/adjust`, { method: 'PATCH', body: JSON.stringify(body) }),
  collectFee: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/finance/collect`, { method: 'POST', body: JSON.stringify(body) }),
  listPayments: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/finance/payments${qs(params)}`),
  refundPayment: (schoolId, paymentId, body) => apiRequest(`/schools/${schoolId}/admin/erp/finance/payments/${paymentId}/refund`, { method: 'POST', body: JSON.stringify(body) }),
  listExpenses: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/finance/expenses${qs(params)}`),
  createExpense: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/finance/expenses`, { method: 'POST', body: JSON.stringify(body) }),
  deleteExpense: (schoolId, id) => apiRequest(`/schools/${schoolId}/admin/erp/finance/expenses/${id}`, { method: 'DELETE' }),
  listPayroll: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/finance/payroll${qs(params)}`),
  createSalarySlip: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/finance/payroll`, { method: 'POST', body: JSON.stringify(body) }),
  paySalarySlip: (schoolId, id, body) => apiRequest(`/schools/${schoolId}/admin/erp/finance/payroll/${id}/pay`, { method: 'PATCH', body: JSON.stringify(body) }),
  getDaybook: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/finance/daybook${qs(params)}`),

  // Phase 8: Communication
  listNotices: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/communication/notices${qs(params)}`),
  createNotice: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/communication/notices`, { method: 'POST', body: JSON.stringify(body) }),
  deleteNotice: (schoolId, id) => apiRequest(`/schools/${schoolId}/admin/erp/communication/notices/${id}`, { method: 'DELETE' }),
  listTemplates: (schoolId) => apiRequest(`/schools/${schoolId}/admin/erp/communication/templates`),
  upsertTemplate: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/communication/templates`, { method: 'POST', body: JSON.stringify(body) }),
  deleteTemplate: (schoolId, id) => apiRequest(`/schools/${schoolId}/admin/erp/communication/templates/${id}`, { method: 'DELETE' }),
  listEvents: (schoolId) => apiRequest(`/schools/${schoolId}/admin/erp/communication/events`),
  createEvent: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/communication/events`, { method: 'POST', body: JSON.stringify(body) }),
  deleteEvent: (schoolId, id) => apiRequest(`/schools/${schoolId}/admin/erp/communication/events/${id}`, { method: 'DELETE' }),

  // Phase 9: Transport
  listTransportRoutes: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/transport/routes${qs(params)}`),
  createTransportRoute: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/transport/routes`, { method: 'POST', body: JSON.stringify(body) }),
  listStops: (schoolId, routeId) => apiRequest(`/schools/${schoolId}/admin/erp/transport/routes/${routeId}/stops`),
  createStop: (schoolId, routeId, body) => apiRequest(`/schools/${schoolId}/admin/erp/transport/routes/${routeId}/stops`, { method: 'POST', body: JSON.stringify(body) }),
  deleteStop: (schoolId, stopId) => apiRequest(`/schools/${schoolId}/admin/erp/transport/stops/${stopId}`, { method: 'DELETE' }),
  listTransportAssignments: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/transport/assignments${qs(params)}`),
  assignTransport: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/transport/assignments`, { method: 'POST', body: JSON.stringify(body) }),

  // Phase 10: Extras
  listLibraryBooks: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/extras/library/books${qs(params)}`),
  createLibraryBook: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/extras/library/books`, { method: 'POST', body: JSON.stringify(body) }),
  listLibraryIssues: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/extras/library/issues${qs(params)}`),
  issueLibraryBook: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/extras/library/issues`, { method: 'POST', body: JSON.stringify(body) }),
  returnLibraryBook: (schoolId, issueId, finePaise = 0) => apiRequest(`/schools/${schoolId}/admin/erp/extras/library/issues/${issueId}/return`, { method: 'POST', body: JSON.stringify({ finePaise }) }),
  listInventory: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/extras/inventory${qs(params)}`),
  createInventoryItem: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/extras/inventory`, { method: 'POST', body: JSON.stringify(body) }),
  adjustInventory: (schoolId, id, body) => apiRequest(`/schools/${schoolId}/admin/erp/extras/inventory/${id}/adjust`, { method: 'POST', body: JSON.stringify(body) }),
  listGatePasses: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/erp/extras/gate-passes${qs(params)}`),
  createGatePass: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/extras/gate-passes`, { method: 'POST', body: JSON.stringify(body) }),
  markGateExit: (schoolId, id) => apiRequest(`/schools/${schoolId}/admin/erp/extras/gate-passes/${id}/exit`, { method: 'PATCH' }),

  // Phase 11: School Website CMS
  getCmsSite: (schoolId) => apiRequest(`/schools/${schoolId}/admin/erp/cms/site`),
  updateCmsSite: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/cms/site`, { method: 'PUT', body: JSON.stringify(body) }),
  upsertCmsPage: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/cms/pages`, { method: 'POST', body: JSON.stringify(body) }),
  deleteCmsPage: (schoolId, id) => apiRequest(`/schools/${schoolId}/admin/erp/cms/pages/${id}`, { method: 'DELETE' }),

  // Phase 12: Reports, Settings, Audit & RBAC
  getAnalytics: (schoolId) => apiRequest(`/schools/${schoolId}/admin/erp/reports/analytics`),
  getSettings: (schoolId) => apiRequest(`/schools/${schoolId}/admin/erp/reports/settings`),
  updateSettings: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/reports/settings`, { method: 'PUT', body: JSON.stringify(body) }),
  listAuditLogs: (schoolId, params) => apiRequest(`/schools/${schoolId}/admin/audit-logs${qs(params)}`),
  getPermissionsMatrix: (schoolId) => apiRequest(`/schools/${schoolId}/admin/erp/reports/permissions-matrix`),
  updatePermission: (schoolId, body) => apiRequest(`/schools/${schoolId}/admin/erp/reports/permissions-matrix`, { method: 'PUT', body: JSON.stringify(body) }),

  // Phase 1 Dynamic RBAC & Departments
  getRbacCatalog: (schoolId) => apiRequest(`/schools/${schoolId}/admin/erp/rbac/catalog`),
  listRbacDepartments: (schoolId) => apiRequest(`/schools/${schoolId}/admin/erp/rbac/departments`),
  createRbacDepartment: (schoolId, body) =>
    apiRequest(`/schools/${schoolId}/admin/erp/rbac/departments`, { method: 'POST', body: JSON.stringify(body) }),
  updateRbacDepartment: (schoolId, departmentId, body) =>
    apiRequest(`/schools/${schoolId}/admin/erp/rbac/departments/${departmentId}`, { method: 'PATCH', body: JSON.stringify(body) }),
  listRbacRoles: (schoolId) => apiRequest(`/schools/${schoolId}/admin/erp/rbac/roles`),
  createRbacRole: (schoolId, body) =>
    apiRequest(`/schools/${schoolId}/admin/erp/rbac/roles`, { method: 'POST', body: JSON.stringify(body) }),
  updateRbacRole: (schoolId, roleId, body) =>
    apiRequest(`/schools/${schoolId}/admin/erp/rbac/roles/${roleId}`, { method: 'PATCH', body: JSON.stringify(body) }),
  duplicateRbacRole: (schoolId, roleId, body = {}) =>
    apiRequest(`/schools/${schoolId}/admin/erp/rbac/roles/${roleId}/duplicate`, { method: 'POST', body: JSON.stringify(body) }),
  getRbacRoleUsers: (schoolId, roleId) =>
    apiRequest(`/schools/${schoolId}/admin/erp/rbac/roles/${roleId}/users`),
  listRbacUsers: (schoolId, params) =>
    apiRequest(`/schools/${schoolId}/admin/erp/rbac/users${qs(params)}`),
  listRbacAssignments: (schoolId) =>
    apiRequest(`/schools/${schoolId}/admin/erp/rbac/assignments`),
  assignRbacRole: (schoolId, body) =>
    apiRequest(`/schools/${schoolId}/admin/erp/rbac/assignments`, { method: 'POST', body: JSON.stringify(body) }),
  revokeRbacAssignment: (schoolId, assignmentId) =>
    apiRequest(`/schools/${schoolId}/admin/erp/rbac/assignments/${assignmentId}`, { method: 'DELETE' }),
  verifyAdminAssignment: (schoolId, assignmentId) =>
    apiRequest(`/schools/${schoolId}/admin/erp/rbac/assignments/${assignmentId}/verify-admin`, { method: 'POST' }),

  // Phase 1B: Staff Accounts, Sessions, Login History & Enhanced Audit Logs
  listStaffAccounts: (schoolId, params) =>
    apiRequest(`/schools/${schoolId}/admin/erp/staff-accounts${qs(params)}`),
  createStaffAccount: (schoolId, body) =>
    apiRequest(`/schools/${schoolId}/admin/erp/staff-accounts`, { method: 'POST', body: JSON.stringify(body) }),
  getStaffAccountDetail: (schoolId, userId) =>
    apiRequest(`/schools/${schoolId}/admin/erp/staff-accounts/${userId}`),
  getStaffAccountSessions: (schoolId, userId) =>
    apiRequest(`/schools/${schoolId}/admin/erp/staff-accounts/${userId}/sessions`),
  getStaffAccountLoginHistory: (schoolId, userId) =>
    apiRequest(`/schools/${schoolId}/admin/erp/staff-accounts/${userId}/login-history`),
  getStaffAccountActivity: (schoolId, userId) =>
    apiRequest(`/schools/${schoolId}/admin/erp/staff-accounts/${userId}/activity`),
  suspendStaffAccount: (schoolId, userId, body = {}) =>
    apiRequest(`/schools/${schoolId}/admin/erp/staff-accounts/${userId}/suspend`, { method: 'POST', body: JSON.stringify(body) }),
  reactivateStaffAccount: (schoolId, userId) =>
    apiRequest(`/schools/${schoolId}/admin/erp/staff-accounts/${userId}/reactivate`, { method: 'POST' }),
  forceLogoutStaffAccount: (schoolId, userId) =>
    apiRequest(`/schools/${schoolId}/admin/erp/staff-accounts/${userId}/force-logout`, { method: 'POST' }),
  revokeStaffSession: (schoolId, userId, sessionId) =>
    apiRequest(`/schools/${schoolId}/admin/erp/staff-accounts/${userId}/sessions/${sessionId}/revoke`, { method: 'POST' }),
  resendStaffInvite: (schoolId, userId) =>
    apiRequest(`/schools/${schoolId}/admin/erp/staff-accounts/${userId}/resend-invite`, { method: 'POST' }),
  getAuditLogDetail: (schoolId, logId) =>
    apiRequest(`/schools/${schoolId}/admin/audit-logs/${logId}`),
  downloadCertificatePdf: async (schoolId, certId, certNumber = '') => {
    const token = getAccessToken();
    const base = import.meta.env.VITE_API_BASE_URL || '/api/v1';
    const res = await fetch(`${base}/schools/${schoolId}/admin/erp/lifecycle/certificates/${certId}/pdf`, {
      method: 'GET',
      credentials: 'include',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    if (!res.ok) {
      throw new Error(`Unable to download certificate PDF (${res.status})`);
    }
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${String(certNumber || `certificate-${certId}`).replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
  },
};
