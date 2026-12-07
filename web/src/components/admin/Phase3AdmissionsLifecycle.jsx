import { useMemo, useState } from 'react';
import { ArrowRightLeft, Plus } from 'lucide-react';
import { adminErpApi } from '../../api/adminErpApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useAdminQuery } from '../../hooks/useAdminQuery.js';
import ApplicationWizardPanel from './ApplicationWizardPanel.jsx';
import CertificatesPanel from './CertificatesPanel.jsx';
import { PaginationBar, SectionHeader, SkeletonRows, StatusPill } from './AdminUiPrimitives.jsx';

export default function Phase3AdmissionsLifecycle({ schoolId }) {
  const { pushToast } = useToast();
  const [subTab, setSubTab] = useState('enquiries');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');

  // Enquiry state
  const [enqForm, setEnqForm] = useState({
    studentName: '',
    parentName: '',
    phone: '',
    email: '',
    desiredClassId: '',
    academicYearId: '',
    source: 'walk_in',
    notes: '',
  });
  const [convertingEnq, setConvertingEnq] = useState(null);
  const [convertForm, setConvertForm] = useState({
    dob: '2014-05-10',
    gender: 'other',
    academicYearId: '',
    classId: '',
    sectionId: '',
    board: 'CBSE',
    admissionType: 'fresh',
  });

  // 5-Step Wizard state
  const [wizardOpen, setWizardOpen] = useState(false);
  const [selectedAppId, setSelectedAppId] = useState(null);

  // Class-wise Table Promotion state (no student chips!)
  const [sourceClassId, setSourceClassId] = useState('');
  const [sourceSectionId, setSourceSectionId] = useState('');
  const [promoteForm, setPromoteForm] = useState({
    toAcademicYearId: '',
    toClassId: '',
    toSectionId: '',
    studentIds: [],
  });

  // Cross-school transfer state
  const [xferForm, setXferForm] = useState({ sourceSchoolCode: '', scholarNumber: '', dob: '' });

  const yearsQ = useAdminQuery(() => adminErpApi.listAcademicYears(schoolId, { limit: 50 }), [schoolId]);
  const classesQ = useAdminQuery(() => adminErpApi.listClasses(schoolId, { limit: 100, activeOnly: 'true' }), [schoolId]);
  const sectionsQ = useAdminQuery(() => adminErpApi.listSections(schoolId, { limit: 200, activeOnly: 'true' }), [schoolId]);
  const enquiriesQ = useAdminQuery(() => adminErpApi.listEnquiries(schoolId, { page, search }), [schoolId, page, search]);
  const appsQ = useAdminQuery(() => adminErpApi.listApplications(schoolId, { page, search }), [schoolId, page, search]);
  const transfersQ = useAdminQuery(() => adminErpApi.listTransfers(schoolId, { page }), [schoolId, page]);

  const promoStudentsQ = useAdminQuery(
    () =>
      adminErpApi.listStudents(schoolId, {
        classId: sourceClassId || undefined,
        sectionId: sourceSectionId || undefined,
        status: 'active',
        limit: 200,
      }),
    [schoolId, sourceClassId, sourceSectionId]
  );

  const allStudentsQ = useAdminQuery(() => adminErpApi.listStudents(schoolId, { limit: 200 }), [schoolId]);

  const years = yearsQ.data?.items || [];
  const classes = classesQ.data?.items || [];
  const sections = sectionsQ.data?.items || [];
  const promoStudents = useMemo(
    () => promoStudentsQ.data?.items || promoStudentsQ.data || [],
    [promoStudentsQ.data]
  );
  const allStudents = allStudentsQ.data?.items || allStudentsQ.data || [];

  const sourceSections = useMemo(
    () => (sourceClassId ? sections.filter((s) => Number(s.class_id) === Number(sourceClassId)) : sections),
    [sections, sourceClassId]
  );
  const targetSections = useMemo(
    () => (promoteForm.toClassId ? sections.filter((s) => Number(s.class_id) === Number(promoteForm.toClassId)) : sections),
    [sections, promoteForm.toClassId]
  );
  const convertSections = useMemo(
    () => (convertForm.classId ? sections.filter((s) => Number(s.class_id) === Number(convertForm.classId)) : sections),
    [sections, convertForm.classId]
  );

  async function run(fn, msg, reloadFn) {
    try {
      const res = await fn();
      pushToast(msg);
      await reloadFn?.(res);
      return res;
    } catch (err) {
      pushToast(err.message, { type: 'error' });
      return null;
    }
  }

  const allVisibleSelected =
    promoStudents.length > 0 && promoStudents.every((s) => promoteForm.studentIds.includes(s.id));

  function toggleSelectAllVisible() {
    if (allVisibleSelected) {
      const visibleSet = new Set(promoStudents.map((s) => s.id));
      setPromoteForm((prev) => ({
        ...prev,
        studentIds: prev.studentIds.filter((id) => !visibleSet.has(id)),
      }));
    } else {
      const merged = new Set([...promoteForm.studentIds, ...promoStudents.map((s) => s.id)]);
      setPromoteForm((prev) => ({ ...prev, studentIds: [...merged] }));
    }
  }

  return (
    <div>
      <SectionHeader
        title="Admissions & Certificates"
        subtitle="Enquiries → 5-step Applications & Private Document Verification → Scholar Allotment → Class-wise Promotion → Certificates (TC, Migration, Character, Bonafide, Study)."
      />

      <div className="apple-tabs" role="tablist" aria-label="Admissions & Certificates tabs">
        {[
          ['enquiries', 'Enquiries'],
          ['applications', 'Applications (5-Step)'],
          ['promote', 'Promotion'],
          ['certificates', 'Certificates (5 Types)'],
          ['transfers', 'Cross-School Transfers'],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            className="apple-tab-btn"
            aria-selected={subTab === id}
            onClick={() => {
              setSubTab(id);
              setPage(1);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: ENQUIRIES */}
      {subTab === 'enquiries' && (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <form
            className="apple-card apple-form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              run(
                () =>
                  adminErpApi.createEnquiry(schoolId, {
                    ...enqForm,
                    desiredClassId: enqForm.desiredClassId || null,
                    academicYearId: enqForm.academicYearId || null,
                  }),
                'Enquiry logged.',
                () => {
                  setEnqForm({
                    studentName: '',
                    parentName: '',
                    phone: '',
                    email: '',
                    desiredClassId: '',
                    academicYearId: '',
                    source: 'walk_in',
                    notes: '',
                  });
                  return enquiriesQ.reload();
                }
              );
            }}
          >
            <div className="apple-field"><label>Student Name</label><input className="apple-input" required value={enqForm.studentName} onChange={(e) => setEnqForm({ ...enqForm, studentName: e.target.value })} /></div>
            <div className="apple-field"><label>Parent Name</label><input className="apple-input" required value={enqForm.parentName} onChange={(e) => setEnqForm({ ...enqForm, parentName: e.target.value })} /></div>
            <div className="apple-field"><label>Phone</label><input className="apple-input" required value={enqForm.phone} onChange={(e) => setEnqForm({ ...enqForm, phone: e.target.value })} /></div>
            <div className="apple-field"><label>Email (optional)</label><input type="email" className="apple-input" value={enqForm.email} onChange={(e) => setEnqForm({ ...enqForm, email: e.target.value })} /></div>
            <div className="apple-field">
              <label>Academic Year</label>
              <select className="apple-select" value={enqForm.academicYearId} onChange={(e) => setEnqForm({ ...enqForm, academicYearId: e.target.value })}>
                <option value="">Any / Current Year</option>
                {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
              </select>
            </div>
            <div className="apple-field">
              <label>Desired Class</label>
              <select className="apple-select" value={enqForm.desiredClassId} onChange={(e) => setEnqForm({ ...enqForm, desiredClassId: e.target.value })}>
                <option value="">Any Active Class</option>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="apple-field">
              <label>Source</label>
              <select className="apple-select" value={enqForm.source} onChange={(e) => setEnqForm({ ...enqForm, source: e.target.value })}>
                <option value="walk_in">Walk-in</option>
                <option value="phone">Phone Call</option>
                <option value="website">School Website</option>
                <option value="referral">Parent Referral</option>
              </select>
            </div>
            <div className="apple-field" style={{ justifyContent: 'flex-end' }}>
              <button type="submit" className="apple-btn apple-btn-primary">Log Enquiry</button>
            </div>
          </form>

          {convertingEnq && (
            <form
              className="apple-card apple-form-grid"
              style={{ borderColor: 'rgba(10, 132, 255, 0.35)' }}
              onSubmit={(e) => {
                e.preventDefault();
                run(
                  () =>
                    adminErpApi.convertEnquiry(schoolId, convertingEnq.id, {
                      dob: convertForm.dob,
                      gender: convertForm.gender,
                      academicYearId: Number(convertForm.academicYearId),
                      classId: Number(convertForm.classId),
                      sectionId: convertForm.sectionId ? Number(convertForm.sectionId) : null,
                      board: convertForm.board,
                      admissionType: convertForm.admissionType,
                    }),
                  'Converted to 5-step application.',
                  async (res) => {
                    const createdId = res?.data?.id;
                    setConvertingEnq(null);
                    await Promise.all([enquiriesQ.reload(), appsQ.reload()]);
                    if (createdId) {
                      setSelectedAppId(createdId);
                      setWizardOpen(true);
                      setSubTab('applications');
                    }
                  }
                );
              }}
            >
              <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>Convert Enquiry: {convertingEnq.student_name}</strong>
                <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => setConvertingEnq(null)}>Cancel</button>
              </div>
              <div className="apple-field"><label>DOB</label><input type="date" className="apple-input" required value={convertForm.dob} onChange={(e) => setConvertForm({ ...convertForm, dob: e.target.value })} /></div>
              <div className="apple-field">
                <label>Gender</label>
                <select className="apple-select" value={convertForm.gender} onChange={(e) => setConvertForm({ ...convertForm, gender: e.target.value })}>
                  <option value="male">Male</option><option value="female">Female</option><option value="other">Other</option>
                </select>
              </div>
              <div className="apple-field">
                <label>Academic Year</label>
                <select className="apple-select" required value={convertForm.academicYearId} onChange={(e) => setConvertForm({ ...convertForm, academicYearId: e.target.value })}>
                  <option value="">Select Year</option>
                  {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
                </select>
              </div>
              <div className="apple-field">
                <label>Target Class</label>
                <select className="apple-select" required value={convertForm.classId} onChange={(e) => setConvertForm({ ...convertForm, classId: e.target.value, sectionId: '' })}>
                  <option value="">Select Class</option>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="apple-field">
                <label>Section</label>
                <select className="apple-select" value={convertForm.sectionId} onChange={(e) => setConvertForm({ ...convertForm, sectionId: e.target.value })}>
                  <option value="">Assign Later</option>
                  {convertSections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div className="apple-field">
                <label>Admission Type</label>
                <select className="apple-select" value={convertForm.admissionType} onChange={(e) => setConvertForm({ ...convertForm, admissionType: e.target.value })}>
                  <option value="fresh">Fresh</option>
                  <option value="transfer">Transfer</option>
                  <option value="mid_term">Mid-Term</option>
                  <option value="cbse_class10_transfer">CBSE Class 10 Transfer</option>
                </select>
              </div>
              <div className="apple-field" style={{ justifyContent: 'flex-end' }}>
                <button type="submit" className="apple-btn apple-btn-primary">Create 5-Step Application</button>
              </div>
            </form>
          )}

          <div className="apple-card">
            <input className="apple-input" style={{ maxWidth: 260, marginBottom: '0.75rem' }} placeholder="Search enquiries..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            {enquiriesQ.loading && !enquiriesQ.data ? <SkeletonRows /> : (
              <div className="table-wrapper" tabIndex={0} role="region" aria-label="Admission enquiries">
                <table className="apple-table">
                  <thead><tr><th>Student</th><th>Parent &amp; Phone</th><th>Class / Year</th><th>Status</th><th>Actions</th></tr></thead>
                  <tbody>
                    {(enquiriesQ.data?.items || []).map((eq) => (
                      <tr key={eq.id}>
                        <td><strong>{eq.student_name}</strong></td>
                        <td>{eq.parent_name} • {eq.phone}</td>
                        <td>{eq.desired_class_name || 'Any'}{eq.academic_year_name ? ` (${eq.academic_year_name})` : ''}</td>
                        <td><StatusPill status={eq.status} /></td>
                        <td>
                          {eq.status !== 'converted' && (
                            <button
                              type="button"
                              className="apple-btn apple-btn-ghost apple-btn-sm"
                              onClick={() => {
                                setConvertingEnq(eq);
                                setConvertForm({
                                  dob: '2014-05-10',
                                  gender: 'other',
                                  academicYearId: String(eq.academic_year_id || years.find((y) => y.is_current)?.id || years[0]?.id || ''),
                                  classId: String(eq.desired_class_id || classes[0]?.id || ''),
                                  sectionId: '',
                                  board: 'CBSE',
                                  admissionType: 'fresh',
                                });
                              }}
                            >
                              Convert to Application
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <PaginationBar meta={enquiriesQ.data?.meta} onPageChange={setPage} />
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: APPLICATIONS (5-STEP WIZARD + LIST) */}
      {subTab === 'applications' && (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <input
              className="apple-input"
              style={{ maxWidth: 280 }}
              placeholder="Search application no, name, phone..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            />
            <button
              type="button"
              className="apple-btn apple-btn-primary"
              onClick={() => {
                setSelectedAppId(null);
                setWizardOpen(true);
              }}
            >
              <Plus size={15} aria-hidden="true" /> New 5-Step Application
            </button>
          </div>

          {wizardOpen && (
            <ApplicationWizardPanel
              schoolId={schoolId}
              applicationId={selectedAppId}
              years={years}
              classes={classes}
              sections={sections}
              onClose={() => setWizardOpen(false)}
              onSaved={() => Promise.all([appsQ.reload(), allStudentsQ.reload(), promoStudentsQ.reload()])}
            />
          )}

          <div className="apple-card">
            {appsQ.loading && !appsQ.data ? <SkeletonRows /> : (
              <div className="table-wrapper" tabIndex={0} role="region" aria-label="Admission applications">
                <table className="apple-table">
                  <thead>
                    <tr>
                      <th>App No</th>
                      <th>Applicant</th>
                      <th>Class • Board • Type</th>
                      <th>OTP &amp; Docs</th>
                      <th>Step</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(appsQ.data?.items || []).map((app) => (
                      <tr key={app.id}>
                        <td><code>{app.application_number || `APP-${app.id}`}</code></td>
                        <td>
                          <strong>{app.applicant_name}</strong>
                          <div style={{ fontSize: '0.78rem', color: 'var(--apple-text-secondary)' }}>{app.contact_phone}</div>
                        </td>
                        <td style={{ fontSize: '0.84rem' }}>
                          {app.class_name || 'Class'}{app.section_name ? ` • ${app.section_name}` : ''}
                          <div style={{ fontSize: '0.75rem', color: 'var(--apple-text-secondary)' }}>
                            {app.board || 'CBSE'} • {app.admission_type || 'fresh'}
                          </div>
                        </td>
                        <td style={{ fontSize: '0.8rem' }}>
                          OTP: <strong>{app.parent_otp_verified || app.otp_verified ? 'Verified' : 'Pending'}</strong>
                          <div>Docs: <strong>{app.verified_docs_count || 0}/{app.docs_count || 0}</strong></div>
                        </td>
                        <td>Step {app.step_completed || 1}/5</td>
                        <td>
                          <StatusPill status={app.status} />
                          {app.generated_code && (
                            <div style={{ fontSize: '0.75rem', marginTop: 2 }}><code>{app.generated_code}</code></div>
                          )}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="apple-btn apple-btn-ghost apple-btn-sm"
                            onClick={() => {
                              setSelectedAppId(app.id);
                              setWizardOpen(true);
                            }}
                          >
                            {app.status === 'pending' ? 'Open Wizard' : 'View'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <PaginationBar meta={appsQ.data?.meta} onPageChange={setPage} />
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: CLASS-WISE TABLE PROMOTION (NO STUDENT CHIPS) */}
      {subTab === 'promote' && (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <form
            className="apple-card apple-form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              if (!promoteForm.studentIds.length) {
                pushToast('Select at least one student from the class table below.', { type: 'error' });
                return;
              }
              run(
                () => adminErpApi.promoteStudents(schoolId, promoteForm),
                `Promoted ${promoteForm.studentIds.length} students.`,
                () => {
                  setPromoteForm((prev) => ({ ...prev, studentIds: [] }));
                  return Promise.all([promoStudentsQ.reload(), allStudentsQ.reload()]);
                }
              );
            }}
          >
            <div className="apple-field">
              <label>Filter Source Class</label>
              <select
                className="apple-select"
                value={sourceClassId}
                onChange={(e) => {
                  setSourceClassId(e.target.value);
                  setSourceSectionId('');
                }}
              >
                <option value="">All Active Classes</option>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="apple-field">
              <label>Filter Source Section</label>
              <select
                className="apple-select"
                value={sourceSectionId}
                onChange={(e) => setSourceSectionId(e.target.value)}
              >
                <option value="">All Sections</option>
                {sourceSections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div className="apple-field">
              <label>Target Academic Year</label>
              <select
                className="apple-select"
                required
                value={promoteForm.toAcademicYearId}
                onChange={(e) => setPromoteForm({ ...promoteForm, toAcademicYearId: e.target.value })}
              >
                <option value="">Select Target Year</option>
                {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
              </select>
            </div>
            <div className="apple-field">
              <label>Target Class</label>
              <select
                className="apple-select"
                required
                value={promoteForm.toClassId}
                onChange={(e) => setPromoteForm({ ...promoteForm, toClassId: e.target.value, toSectionId: '' })}
              >
                <option value="">Select Target Class</option>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="apple-field">
              <label>Target Section</label>
              <select
                className="apple-select"
                required
                value={promoteForm.toSectionId}
                onChange={(e) => setPromoteForm({ ...promoteForm, toSectionId: e.target.value })}
              >
                <option value="">Select Target Section</option>
                {targetSections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div className="apple-field" style={{ justifyContent: 'flex-end' }}>
              <button type="submit" className="apple-btn apple-btn-primary">
                Promote Selected ({promoteForm.studentIds.length})
              </button>
            </div>
          </form>

          <div className="apple-card">
            {promoStudentsQ.loading && !promoStudents.length ? <SkeletonRows /> : (
              <div className="table-wrapper" tabIndex={0} role="region" aria-label="Class-wise promotion table">
                <table className="apple-table">
                  <thead>
                    <tr>
                      <th style={{ width: 42 }}>
                        <input
                          type="checkbox"
                          aria-label="Select all visible students"
                          checked={allVisibleSelected}
                          onChange={toggleSelectAllVisible}
                        />
                      </th>
                      <th>Scholar No</th>
                      <th>Enrollment No</th>
                      <th>Student Name</th>
                      <th>Current Class &amp; Section</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {promoStudents.map((st) => {
                      const checked = promoteForm.studentIds.includes(st.id);
                      return (
                        <tr key={st.id}>
                          <td>
                            <input
                              type="checkbox"
                              aria-label={`Select ${st.full_name}`}
                              checked={checked}
                              onChange={(e) =>
                                setPromoteForm((prev) => ({
                                  ...prev,
                                  studentIds: e.target.checked
                                    ? [...prev.studentIds, st.id]
                                    : prev.studentIds.filter((x) => x !== st.id),
                                }))
                              }
                            />
                          </td>
                          <td>
                            <code>{st.scholar_number}</code>
                            {st.legacy_scholar_number && st.legacy_scholar_number !== st.scholar_number && (
                              <div style={{ fontSize: '0.72rem', color: 'var(--apple-text-secondary)' }}>
                                Legacy: {st.legacy_scholar_number}
                              </div>
                            )}
                          </td>
                          <td><code>{st.enrollment_number || '—'}</code></td>
                          <td><strong>{st.full_name}</strong></td>
                          <td>{st.class_name || 'Unassigned'}{st.section_name ? ` • ${st.section_name}` : ''}</td>
                          <td><StatusPill status={st.status || 'active'} /></td>
                        </tr>
                      );
                    })}
                    {promoStudents.length === 0 && (
                      <tr>
                        <td colSpan={6} style={{ color: 'var(--apple-text-secondary)', textAlign: 'center', padding: '1.25rem' }}>
                          No active students found in the selected class &amp; section.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: CERTIFICATES (TC, MIGRATION, CHARACTER, BONAFIDE, STUDY) */}
      {subTab === 'certificates' && (
        <CertificatesPanel schoolId={schoolId} students={allStudents} />
      )}

      {/* TAB 5: CROSS-SCHOOL TRANSFERS */}
      {subTab === 'transfers' && (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <form
            className="apple-card apple-form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => adminErpApi.initiateTransfer(schoolId, xferForm), 'Cross-school transfer completed.', () => {
                setXferForm({ sourceSchoolCode: '', scholarNumber: '', dob: '' });
                return transfersQ.reload();
              });
            }}
          >
            <div className="apple-field"><label>Source School Code</label><input className="apple-input" required placeholder="SCH-1001" value={xferForm.sourceSchoolCode} onChange={(e) => setXferForm({ ...xferForm, sourceSchoolCode: e.target.value })} /></div>
            <div className="apple-field"><label>Scholar No</label><input className="apple-input" required value={xferForm.scholarNumber} onChange={(e) => setXferForm({ ...xferForm, scholarNumber: e.target.value })} /></div>
            <div className="apple-field"><label>Date of Birth</label><input type="date" className="apple-input" required value={xferForm.dob} onChange={(e) => setXferForm({ ...xferForm, dob: e.target.value })} /></div>
            <div className="apple-field" style={{ justifyContent: 'flex-end' }}>
              <button type="submit" className="apple-btn apple-btn-primary">
                <ArrowRightLeft size={15} aria-hidden="true" /> Import Transfer Student
              </button>
            </div>
          </form>

          <div className="apple-card">
            {transfersQ.loading && !transfersQ.data ? <SkeletonRows /> : (
              <div className="table-wrapper" tabIndex={0} role="region" aria-label="Cross-school transfers">
                <table className="apple-table">
                  <thead><tr><th>Direction</th><th>Student / Scholar</th><th>Peer School</th><th>Date</th></tr></thead>
                  <tbody>
                    {(transfersQ.data?.items || []).map((x) => (
                      <tr key={x.id}>
                        <td><StatusPill status={Number(x.from_school_id) === Number(schoolId) ? 'transferred' : 'active'} /></td>
                        <td>{x.student_name || `Student #${x.student_id}`} ({x.scholar_number_snapshot})</td>
                        <td>{Number(x.from_school_id) === Number(schoolId) ? `To ${x.to_school_name}` : `From ${x.from_school_name}`}</td>
                        <td>{String(x.transferred_at).slice(0, 10)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
