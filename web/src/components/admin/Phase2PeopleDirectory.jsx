import { useState } from 'react';
import { Eye, KeyRound, Link2, Upload, X } from 'lucide-react';
import { adminErpApi } from '../../api/adminErpApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useAdminQuery } from '../../hooks/useAdminQuery.js';
import ConfirmDialog from '../ConfirmDialog.jsx';
import { EmptyState, PaginationBar, SectionHeader, SkeletonRows, StatusPill } from './AdminUiPrimitives.jsx';
import CloudinaryUploadField from './CloudinaryUploadField.jsx';

export default function Phase2PeopleDirectory({ schoolId }) {
  const { pushToast } = useToast();
  const [subTab, setSubTab] = useState('students');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [sectionFilter, setSectionFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [tempCreds, setTempCreds] = useState(null);
  const [confirmState, setConfirmState] = useState(null);

  const classesQ = useAdminQuery(() => adminErpApi.listClasses(schoolId, { limit: 100, activeOnly: 'true' }), [schoolId]);
  const sectionsQ = useAdminQuery(() => adminErpApi.listSections(schoolId, { limit: 200, activeOnly: 'true' }), [schoolId]);

  const studentsQ = useAdminQuery(
    () =>
      adminErpApi.listStudents(schoolId, {
        page,
        search: search || undefined,
        classId: classFilter || undefined,
        sectionId: sectionFilter || undefined,
        status: statusFilter || undefined,
        limit: 20,
      }),
    [schoolId, page, search, classFilter, sectionFilter, statusFilter]
  );
  const teachersQ = useAdminQuery(() => adminErpApi.listTeachers(schoolId, { page, limit: 20 }), [schoolId, page], { enabled: subTab === 'teachers' });
  const staffQ = useAdminQuery(() => adminErpApi.listStaff(schoolId, { page, limit: 20 }), [schoolId, page], { enabled: subTab === 'staff' });
  const parentsQ = useAdminQuery(() => adminErpApi.listParents(schoolId, { page, search, limit: 20 }), [schoolId, page, search], { enabled: subTab === 'parents' });
  const membersQ = useAdminQuery(() => adminErpApi.listMembers(schoolId, { page, search, limit: 20 }), [schoolId, page, search], { enabled: subTab === 'roles' });
  const rbacRolesQ = useAdminQuery(() => adminErpApi.listRbacRoles(schoolId), [schoolId], { enabled: subTab === 'roles' });
  const rbacAssignmentsQ = useAdminQuery(() => adminErpApi.listRbacAssignments(schoolId), [schoolId], { enabled: subTab === 'roles' });
  const [roleDraftByUser, setRoleDraftByUser] = useState({});

  const [tchForm, setTchForm] = useState({
    fullName: '', email: '', phone: '', employeeCode: '', qualification: '', specialization: '', photoUrl: '', photoPublicId: '',
  });
  const [stfForm, setStfForm] = useState({
    fullName: '', staffType: 'guard', employeeCode: '', phone: '', email: '', licenseNumber: '', photoUrl: '', photoPublicId: '',
  });
  const [parForm, setParForm] = useState({ fullName: '', phone: '', email: '', occupation: '' });
  const [linkForm, setLinkForm] = useState({ parentId: '', studentId: '', relationship: 'guardian' });
  const [bulkForm, setBulkForm] = useState({
    entityType: 'teacher',
    csvText: 'full_name,email,employee_code,specialization\nAnita Teacher,anita@school.edu,TCH-201,Mathematics',
  });

  const classes = classesQ.data?.items || [];
  const sections = sectionsQ.data?.items || [];
  const filteredSections = sections.filter((s) => !classFilter || s.class_id === Number(classFilter));
  const students = studentsQ.data?.items || studentsQ.data || [];
  const teachers = teachersQ.data?.items || teachersQ.data || [];
  const staff = staffQ.data?.items || staffQ.data || [];
  const parents = parentsQ.data?.items || [];
  const members = membersQ.data?.items || [];

  async function run(fn, msg, reloadFn) {
    try {
      const res = await fn();
      pushToast(msg);
      if (res?.data?.temporaryPassword) {
        setTempCreds({ label: msg, password: res.data.temporaryPassword });
      }
      await reloadFn?.();
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    }
  }

  return (
    <div>
      <SectionHeader
        title="People Directory & Credentials"
        subtitle="Students appear here automatically after admission approval. Manage parents, teachers, guards, drivers, photos, and multi-role access."
      />

      {tempCreds && (
        <div className="apple-card" style={{ borderColor: 'rgba(0, 113, 227, 0.45)', marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <span>
            <strong>Generated Temporary Password ({tempCreds.label}):</strong>{' '}
            <code style={{ fontWeight: 700, padding: '2px 8px', borderRadius: 6, background: 'var(--apple-surface-muted)' }}>{tempCreds.password}</code>
          </span>
          <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => setTempCreds(null)}>Dismiss</button>
        </div>
      )}

      <div className="apple-tabs" role="tablist">
        {[
          ['students', 'Students Directory'],
          ['parents', 'Parents & Siblings'],
          ['teachers', 'Teachers'],
          ['staff', 'Staff / Guard / Driver'],
          ['roles', 'Multi-Role & Credentials'],
          ['import', 'Bulk CSV Import'],
        ].map(([id, label]) => (
          <button key={id} type="button" role="tab" className="apple-tab-btn" aria-selected={subTab === id} onClick={() => { setSubTab(id); setPage(1); }}>
            {label}
          </button>
        ))}
      </div>

      {subTab === 'students' && (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <div className="apple-card" style={{ borderColor: 'rgba(0, 113, 227, 0.28)', fontSize: '0.86rem', color: 'var(--apple-text-secondary)' }}>
            New students are enrolled through <strong>Admissions &amp; Certificates</strong> (5-step application → document verification → approval). Direct manual addition is disabled to protect scholar &amp; enrollment sequence integrity.
          </div>

          <div className="apple-card">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '0.6rem', marginBottom: '0.85rem' }}>
              <input
                className="apple-input"
                placeholder="Search scholar no, enrollment no, or name..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              />
              <select
                aria-label="Filter by class"
                className="apple-select"
                value={classFilter}
                onChange={(e) => { setClassFilter(e.target.value); setSectionFilter(''); setPage(1); }}
              >
                <option value="">All Classes</option>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select
                aria-label="Filter by section"
                className="apple-select"
                value={sectionFilter}
                onChange={(e) => { setSectionFilter(e.target.value); setPage(1); }}
              >
                <option value="">All Sections</option>
                {filteredSections.map((s) => <option key={s.id} value={s.id}>{s.class_name} • {s.name}</option>)}
              </select>
              <select
                aria-label="Filter by status"
                className="apple-select"
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
              >
                <option value="">All Statuses</option>
                <option value="active">Active</option>
                <option value="transferred">Transferred</option>
                <option value="graduated">Graduated</option>
                <option value="dropped">Dropped</option>
              </select>
            </div>

            {studentsQ.loading ? (
              <SkeletonRows />
            ) : students.length === 0 ? (
              <EmptyState title="No students match your filters" description="Approve an admission application or adjust class/section filters." />
            ) : (
              <div className="table-wrapper" tabIndex={0} role="region" aria-label="Students directory">
                <table className="apple-table">
                  <thead>
                    <tr>
                      <th>Scholar No</th>
                      <th>Enrollment No</th>
                      <th>Name</th>
                      <th>Class • Section</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {students.map((s) => (
                      <tr key={s.id}>
                        <td>
                          <code>{s.scholar_number}</code>
                          {s.legacy_scholar_number && s.legacy_scholar_number !== s.scholar_number && (
                            <div style={{ fontSize: '0.72rem', color: 'var(--apple-text-secondary)' }}>
                              Old: {s.legacy_scholar_number}
                            </div>
                          )}
                        </td>
                        <td><code>{s.enrollment_number || '—'}</code></td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            {s.photo_url && (
                              <img src={s.photo_url} alt="" style={{ width: 28, height: 28, borderRadius: 99, objectFit: 'cover' }} />
                            )}
                            <strong>{s.full_name}</strong>
                          </div>
                        </td>
                        <td>{s.class_name || '—'} {s.section_name ? `• ${s.section_name}` : ''}</td>
                        <td><StatusPill status={s.status} /></td>
                        <td style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="apple-btn apple-btn-ghost apple-btn-sm"
                            onClick={() => setSelectedStudent(s)}
                          >
                            <Eye size={13} aria-hidden="true" /> View
                          </button>
                          <button
                            type="button"
                            className="apple-btn apple-btn-ghost apple-btn-sm"
                            onClick={() =>
                              setConfirmState({
                                title: `${s.status === 'active' ? 'Deactivate' : 'Reactivate'} ${s.full_name}?`,
                                message: 'Status updates immediately across portals.',
                                onConfirm: () =>
                                  run(
                                    () => adminErpApi.updateStudent(schoolId, s.id, { status: s.status === 'active' ? 'dropped' : 'active' }),
                                    'Student status updated.',
                                    studentsQ.reload
                                  ),
                              })
                            }
                          >
                            {s.status === 'active' ? 'Deactivate' : 'Activate'}
                          </button>
                          {s.user_id && (
                            <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => run(() => adminErpApi.resetUserCredential(schoolId, s.user_id), s.full_name)}>
                              <KeyRound size={13} aria-hidden="true" /> Reset Login
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <PaginationBar meta={studentsQ.data?.meta} onPageChange={setPage} />
          </div>
        </div>
      )}

      {selectedStudent && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="student-detail-title"
          style={{
            position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.55)', display: 'grid', placeItems: 'center', zIndex: 60, padding: '1rem',
          }}
        >
          <div className="apple-card" style={{ width: 'min(540px, 100%)', display: 'grid', gap: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 id="student-detail-title" style={{ margin: 0, fontSize: '1.05rem', fontFamily: 'var(--apple-font)' }}>
                {selectedStudent.full_name}
              </h3>
              <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => setSelectedStudent(null)}>
                <X size={15} aria-hidden="true" />
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.5rem', fontSize: '0.85rem' }}>
              <div><strong>Scholar No:</strong> <code>{selectedStudent.scholar_number}</code></div>
              <div><strong>Legacy No:</strong> <code>{selectedStudent.legacy_scholar_number || '—'}</code></div>
              <div><strong>Enrollment No:</strong> <code>{selectedStudent.enrollment_number || '—'}</code></div>
              <div><strong>Status:</strong> <StatusPill status={selectedStudent.status} /></div>
              <div><strong>Class / Section:</strong> {selectedStudent.class_name || '—'} {selectedStudent.section_name ? `• ${selectedStudent.section_name}` : ''}</div>
              <div><strong>DOB / Gender:</strong> {selectedStudent.dob ? String(selectedStudent.dob).slice(0, 10) : '—'} • {selectedStudent.gender}</div>
              <div><strong>Email:</strong> {selectedStudent.email || '—'}</div>
              <div><strong>Phone:</strong> {selectedStudent.phone || '—'}</div>
            </div>
            <div>
              <strong style={{ fontSize: '0.85rem' }}>Linked Parents:</strong>
              {(selectedStudent.parents || []).length === 0 ? (
                <div style={{ fontSize: '0.82rem', color: 'var(--apple-text-secondary)' }}>No linked parents yet.</div>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.35rem' }}>
                  {selectedStudent.parents.map((p) => (
                    <span key={p.id} className="apple-pill apple-pill-info">
                      {p.fullName} ({p.relationship}) • {p.phone || p.email}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === 'parents' && (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <div className="apple-grid-2">
            <form
              className="apple-card apple-form-grid"
              onSubmit={(e) => {
                e.preventDefault();
                run(() => adminErpApi.createParent(schoolId, parForm), 'Parent added.', () => {
                  setParForm({ fullName: '', phone: '', email: '', occupation: '' });
                  return parentsQ.reload();
                });
              }}
            >
              <div className="apple-field"><label>Parent Name</label><input className="apple-input" required value={parForm.fullName} onChange={(e) => setParForm({ ...parForm, fullName: e.target.value })} /></div>
              <div className="apple-field"><label>Phone</label><input className="apple-input" required value={parForm.phone} onChange={(e) => setParForm({ ...parForm, phone: e.target.value })} placeholder="9876543210" /></div>
              <div className="apple-field"><label>Email (optional)</label><input type="email" className="apple-input" value={parForm.email} onChange={(e) => setParForm({ ...parForm, email: e.target.value })} /></div>
              <div className="apple-field" style={{ justifyContent: 'flex-end' }}><button type="submit" className="apple-btn apple-btn-primary">Add Parent</button></div>
            </form>

            <form
              className="apple-card apple-form-grid"
              onSubmit={(e) => {
                e.preventDefault();
                run(() => adminErpApi.linkParentStudent(schoolId, linkForm), 'Sibling / child linked.', parentsQ.reload);
              }}
            >
              <div className="apple-field">
                <label>Parent</label>
                <select className="apple-select" required value={linkForm.parentId} onChange={(e) => setLinkForm({ ...linkForm, parentId: e.target.value })}>
                  <option value="">Select Parent</option>
                  {parents.map((p) => <option key={p.id} value={p.id}>{p.full_name} ({p.phone || p.email})</option>)}
                </select>
              </div>
              <div className="apple-field">
                <label>Student</label>
                <select className="apple-select" required value={linkForm.studentId} onChange={(e) => setLinkForm({ ...linkForm, studentId: e.target.value })}>
                  <option value="">Select Student</option>
                  {students.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.scholar_number})</option>)}
                </select>
              </div>
              <div className="apple-field">
                <label>Relationship</label>
                <select className="apple-select" value={linkForm.relationship} onChange={(e) => setLinkForm({ ...linkForm, relationship: e.target.value })}>
                  <option value="father">Father</option><option value="mother">Mother</option><option value="guardian">Guardian</option>
                </select>
              </div>
              <div className="apple-field" style={{ justifyContent: 'flex-end' }}>
                <button type="submit" className="apple-btn apple-btn-primary"><Link2 size={14} aria-hidden="true" /> Link Sibling</button>
              </div>
            </form>
          </div>

          <div className="apple-card">
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Parents table">
              <table className="apple-table">
                <thead><tr><th>Parent</th><th>Contact</th><th>Linked Children</th><th>Action</th></tr></thead>
                <tbody>
                  {parents.map((p) => (
                    <tr key={p.id}>
                      <td><strong>{p.full_name}</strong></td>
                      <td>{p.phone || p.email || '—'}</td>
                      <td>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                          {(p.children || []).map((c) => (
                            <span key={c.studentId} className="apple-pill">
                              {c.fullName} ({c.relationship})
                              <button type="button" style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0 }} aria-label={`Unlink ${c.fullName}`} onClick={() => run(() => adminErpApi.unlinkParentStudent(schoolId, p.id, c.studentId), 'Child unlinked.', parentsQ.reload)}>×</button>
                            </span>
                          ))}
                        </div>
                      </td>
                      <td>
                        {p.user_id && <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => run(() => adminErpApi.resetUserCredential(schoolId, p.user_id), p.full_name)}>Reset Login</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar meta={parentsQ.data?.meta} onPageChange={setPage} />
          </div>
        </div>
      )}

      {subTab === 'teachers' && (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <form
            className="apple-card apple-form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => adminErpApi.createTeacher(schoolId, tchForm), 'Teacher added.', () => {
                setTchForm({ fullName: '', email: '', phone: '', employeeCode: '', qualification: '', specialization: '', photoUrl: '', photoPublicId: '' });
                return teachersQ.reload();
              });
            }}
          >
            <div className="apple-field"><label>Name</label><input className="apple-input" required value={tchForm.fullName} onChange={(e) => setTchForm({ ...tchForm, fullName: e.target.value })} /></div>
            <div className="apple-field"><label>Email</label><input type="email" className="apple-input" required value={tchForm.email} onChange={(e) => setTchForm({ ...tchForm, email: e.target.value })} /></div>
            <div className="apple-field"><label>Employee Code</label><input className="apple-input" required value={tchForm.employeeCode} onChange={(e) => setTchForm({ ...tchForm, employeeCode: e.target.value.toUpperCase() })} placeholder="TCH-101" /></div>
            <div className="apple-field"><label>Specialization</label><input className="apple-input" value={tchForm.specialization} onChange={(e) => setTchForm({ ...tchForm, specialization: e.target.value })} placeholder="Physics" /></div>
            <CloudinaryUploadField
              schoolId={schoolId}
              folder="teachers"
              label="Teacher Photo"
              valueUrl={tchForm.photoUrl}
              publicId={tchForm.photoPublicId}
              onChange={({ publicId, url }) => setTchForm({ ...tchForm, photoPublicId: publicId, photoUrl: url })}
            />
            <div className="apple-field" style={{ justifyContent: 'flex-end' }}><button type="submit" className="apple-btn apple-btn-primary">Add Teacher</button></div>
          </form>

          <div className="apple-card">
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Teachers directory">
              <table className="apple-table">
                <thead><tr><th>Emp Code</th><th>Name</th><th>Email</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>
                  {teachers.map((t) => (
                    <tr key={t.id}>
                      <td><code>{t.employee_code}</code></td>
                      <td><strong>{t.name || t.full_name}</strong></td>
                      <td>{t.email || '—'}</td>
                      <td><StatusPill status={t.status} /></td>
                      <td style={{ display: 'flex', gap: '0.35rem' }}>
                        <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => run(() => adminErpApi.updateTeacher(schoolId, t.id, { status: t.status === 'active' ? 'resigned' : 'active' }), 'Teacher status updated.', teachersQ.reload)}>
                          {t.status === 'active' ? 'Deactivate' : 'Activate'}
                        </button>
                        {t.user_id && <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => run(() => adminErpApi.resetUserCredential(schoolId, t.user_id), t.name || t.employee_code)}>Reset Login</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'staff' && (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <form
            className="apple-card apple-form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => adminErpApi.createStaff(schoolId, stfForm), 'Staff member added.', () => {
                setStfForm({ fullName: '', staffType: 'guard', employeeCode: '', phone: '', email: '', licenseNumber: '', photoUrl: '', photoPublicId: '' });
                return staffQ.reload();
              });
            }}
          >
            <div className="apple-field"><label>Name</label><input className="apple-input" required value={stfForm.fullName} onChange={(e) => setStfForm({ ...stfForm, fullName: e.target.value })} /></div>
            <div className="apple-field">
              <label>Staff Type</label>
              <select className="apple-select" value={stfForm.staffType} onChange={(e) => setStfForm({ ...stfForm, staffType: e.target.value })}>
                <option value="guard">Guard</option><option value="driver">Driver</option><option value="clerk">Clerk</option><option value="peon">Peon</option><option value="other">Other</option>
              </select>
            </div>
            <div className="apple-field"><label>Employee Code</label><input className="apple-input" required value={stfForm.employeeCode} onChange={(e) => setStfForm({ ...stfForm, employeeCode: e.target.value.toUpperCase() })} /></div>
            <div className="apple-field"><label>Phone</label><input className="apple-input" value={stfForm.phone} onChange={(e) => setStfForm({ ...stfForm, phone: e.target.value })} /></div>
            <div className="apple-field"><label>Driver License (if driver)</label><input className="apple-input" value={stfForm.licenseNumber} onChange={(e) => setStfForm({ ...stfForm, licenseNumber: e.target.value })} /></div>
            <CloudinaryUploadField
              schoolId={schoolId}
              folder="staff"
              label="Staff Photo"
              valueUrl={stfForm.photoUrl}
              publicId={stfForm.photoPublicId}
              onChange={({ publicId, url }) => setStfForm({ ...stfForm, photoPublicId: publicId, photoUrl: url })}
            />
            <div className="apple-field" style={{ justifyContent: 'flex-end' }}><button type="submit" className="apple-btn apple-btn-primary">Add Staff</button></div>
          </form>

          <div className="apple-card">
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Staff directory">
              <table className="apple-table">
                <thead><tr><th>Code</th><th>Name</th><th>Type</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>
                  {staff.map((st) => (
                    <tr key={st.id}>
                      <td><code>{st.employee_code}</code></td>
                      <td><strong>{st.full_name}</strong></td>
                      <td><StatusPill status={st.staff_type} /></td>
                      <td><StatusPill status={st.status} /></td>
                      <td>
                        <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => run(() => adminErpApi.updateStaff(schoolId, st.id, { status: st.status === 'active' ? 'resigned' : 'active' }), 'Staff status updated.', staffQ.reload)}>
                          {st.status === 'active' ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'roles' && (
        <div className="apple-card">
          <div className="table-wrapper" tabIndex={0} role="region" aria-label="School members multi-role assignments">
            <table className="apple-table">
              <thead><tr><th>Name</th><th>Contact</th><th>Assigned DB Roles</th><th>Assign Role (from DB)</th><th>Credential</th></tr></thead>
              <tbody>
                {members.map((m) => {
                  const userAssignments = (rbacAssignmentsQ.data || []).filter((a) => Number(a.user_id) === Number(m.id));
                  const legacyRoles = (m.roles || []).filter((r) => r.isActive);
                  const activeDbRoles = (rbacRolesQ.data || []).filter((r) => r.is_active !== false);
                  const selectedRoleId = roleDraftByUser[m.id] || '';
                  return (
                    <tr key={m.id}>
                      <td><strong>{m.name}</strong></td>
                      <td>{m.email || m.phone || '—'}</td>
                      <td>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                          {userAssignments.map((a) => (
                            <span
                              key={`asg-${a.id}`}
                              className="apple-pill apple-pill-info"
                              style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                            >
                              {a.role_name || a.role_code}
                              <button
                                type="button"
                                aria-label={`Remove ${a.role_name || a.role_code}`}
                                style={{ border: 0, background: 'transparent', cursor: 'pointer', padding: 0, fontWeight: 700, color: 'inherit' }}
                                onClick={() =>
                                  run(
                                    () => adminErpApi.revokeRbacAssignment(schoolId, a.id),
                                    `Removed "${a.role_name || a.role_code}".`,
                                    () => Promise.all([rbacAssignmentsQ.reload(), membersQ.reload()])
                                  )
                                }
                              >
                                ×
                              </button>
                            </span>
                          ))}
                          {legacyRoles
                            .filter((lr) => !userAssignments.some((a) => a.role_code === lr.role))
                            .map((lr) => (
                              <span key={`leg-${lr.role}`} className="apple-pill">
                                {lr.role}
                              </span>
                            ))}
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
                          <select
                            className="apple-select"
                            style={{ minWidth: 150 }}
                            value={selectedRoleId}
                            onChange={(e) => setRoleDraftByUser((prev) => ({ ...prev, [m.id]: e.target.value }))}
                          >
                            <option value="">Select role…</option>
                            {activeDbRoles.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.name}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className="apple-btn apple-btn-primary apple-btn-sm"
                            disabled={!selectedRoleId}
                            onClick={() =>
                              run(
                                () => adminErpApi.assignRbacRole(schoolId, { userId: m.id, roleId: Number(selectedRoleId) }),
                                'Role assigned.',
                                () => Promise.all([rbacAssignmentsQ.reload(), membersQ.reload()])
                              )
                            }
                          >
                            Assign
                          </button>
                        </div>
                      </td>
                      <td>
                        <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => run(() => adminErpApi.resetUserCredential(schoolId, m.id), m.name)}>
                          <KeyRound size={13} aria-hidden="true" /> Reset Password
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <PaginationBar meta={membersQ.data?.meta} onPageChange={setPage} />
        </div>
      )}

      {subTab === 'import' && (
        <form
          className="apple-card"
          style={{ display: 'grid', gap: '0.85rem' }}
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const res = await adminErpApi.bulkImportPeople(schoolId, bulkForm);
              pushToast(`Imported ${res.data.importedCount} row(s), ${res.data.errorCount} error(s).`);
              return res;
            }, 'Bulk import processed.', () => Promise.all([studentsQ.reload(), teachersQ.reload(), staffQ.reload()]));
          }}
        >
          <div className="apple-field" style={{ maxWidth: 260 }}>
            <label>Entity Type</label>
            <select className="apple-select" value={bulkForm.entityType} onChange={(e) => setBulkForm({ ...bulkForm, entityType: e.target.value })}>
              <option value="teacher">Teachers CSV</option>
              <option value="staff">Staff CSV</option>
              <option value="student">Legacy Students CSV Migration</option>
            </select>
          </div>
          <div className="apple-field">
            <label>Paste CSV / Excel Tab-Separated Rows</label>
            <textarea className="apple-textarea" rows={7} value={bulkForm.csvText} onChange={(e) => setBulkForm({ ...bulkForm, csvText: e.target.value })} />
          </div>
          <div>
            <button type="submit" className="apple-btn apple-btn-primary"><Upload size={15} aria-hidden="true" /> Import Records</button>
          </div>
        </form>
      )}

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        destructive
        onCancel={() => setConfirmState(null)}
        onConfirm={() => {
          const fn = confirmState?.onConfirm;
          setConfirmState(null);
          fn?.();
        }}
      />
    </div>
  );
}
