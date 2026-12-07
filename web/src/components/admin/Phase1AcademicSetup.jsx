import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Check,
  Layers,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { adminErpApi } from '../../api/adminErpApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useAdminQuery } from '../../hooks/useAdminQuery.js';
import ConfirmDialog from '../ConfirmDialog.jsx';
import { EmptyState, PaginationBar, SectionHeader, SkeletonRows, StatusPill } from './AdminUiPrimitives.jsx';

const WEEKDAYS = [
  [1, 'Mon'],
  [2, 'Tue'],
  [3, 'Wed'],
  [4, 'Thu'],
  [5, 'Fri'],
  [6, 'Sat'],
  [7, 'Sun'],
];

const moveId = (items, index, delta) => {
  const target = index + delta;
  if (target < 0 || target >= items.length) return null;
  const ids = items.map((item) => item.id);
  const [moved] = ids.splice(index, 1);
  ids.splice(target, 0, moved);
  return ids;
};

export default function Phase1AcademicSetup({ schoolId, embedded = false, initialTab = 'classes' }) {
  const { pushToast } = useToast();
  const [subTab, setSubTab] = useState(initialTab);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [confirmState, setConfirmState] = useState(null);
  const [sectionClassFilter, setSectionClassFilter] = useState('');
  const [editingClass, setEditingClass] = useState(null);
  const [editingSection, setEditingSection] = useState(null);

  const yearsQ = useAdminQuery(() => adminErpApi.listAcademicYears(schoolId, { page, search }), [schoolId, page, search]);
  const classesQ = useAdminQuery(() => adminErpApi.listClasses(schoolId, { limit: 100 }), [schoolId]);
  const sectionsQ = useAdminQuery(() => adminErpApi.listSections(schoolId, { limit: 200 }), [schoolId], {
    enabled: subTab === 'classes' || subTab === 'subjects',
  });
  const subjectsQ = useAdminQuery(() => adminErpApi.listSubjects(schoolId, { limit: 100 }), [schoolId], {
    enabled: subTab === 'subjects',
  });
  const teachersQ = useAdminQuery(() => adminErpApi.listTeachers(schoolId, { limit: 100 }), [schoolId], {
    enabled: subTab === 'classes' || subTab === 'subjects',
  });
  const mappingsQ = useAdminQuery(() => adminErpApi.listClassSubjects(schoolId, { limit: 100 }), [schoolId], {
    enabled: subTab === 'subjects',
  });
  const scalesQ = useAdminQuery(() => adminErpApi.listGradingScales(schoolId), [schoolId], {
    enabled: subTab === 'grading',
  });
  const workingQ = useAdminQuery(() => adminErpApi.getWorkingDays(schoolId), [schoolId], {
    enabled: subTab === 'calendar',
  });
  const holidaysQ = useAdminQuery(() => adminErpApi.listHolidays(schoolId, { limit: 100 }), [schoolId], {
    enabled: subTab === 'calendar',
  });

  // Forms
  const [yearForm, setYearForm] = useState({ name: '', startDate: '', endDate: '', isCurrent: true });
  const [classForm, setClassForm] = useState({
    name: '',
    displayOrder: '',
    academicYearId: '',
    allowStudentLogin: false,
  });
  const [sectionForm, setSectionForm] = useState({
    classId: '',
    name: '',
    capacity: 40,
    classTeacherId: '',
  });
  const [subjectForm, setSubjectForm] = useState({ name: '', code: '' });
  const [mapForm, setMapForm] = useState({ academicYearId: '', classId: '', sectionId: '', subjectId: '', teacherId: '' });
  const [scaleForm, setScaleForm] = useState({ name: 'CBSE 8-Point Scale', isDefault: true });
  const [holidayForm, setHolidayForm] = useState({ academicYearId: '', title: '', holidayType: 'public', startDate: '', endDate: '' });

  const years = yearsQ.data?.items || [];
  const classes = classesQ.data?.items || [];
  const activeClasses = classes.filter((c) => c.is_active !== false);
  const sections = sectionsQ.data?.items || [];
  const filteredSections = sectionClassFilter
    ? sections.filter((s) => s.class_id === Number(sectionClassFilter))
    : sections;
  const subjects = subjectsQ.data?.items || [];
  const teachers = teachersQ.data?.items || teachersQ.data || [];
  const mappings = mappingsQ.data?.items || [];
  const workingDays = workingQ.data?.working_days || [1, 2, 3, 4, 5, 6];

  async function runAction(fn, okMsg, reloadFn) {
    try {
      await fn();
      pushToast(okMsg);
      await reloadFn?.();
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    }
  }

  return (
    <div>
      {!embedded && (
        <SectionHeader
          title="Academic Structure & Calendar"
          subtitle="Configure your school's dynamic classes, custom sections, academic sessions, subjects, grading scales, working days, and holidays."
        />
      )}

      <div className="apple-tabs" role="tablist" aria-label="Academic structure sections">
        {[
          ['classes', 'Classes & Sections'],
          ['years', 'Academic Sessions'],
          ['subjects', 'Subjects & Mapping'],
          ['grading', 'Grading Scales'],
          ['calendar', 'Working Days & Holidays'],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            className="apple-tab-btn"
            aria-selected={subTab === id}
            onClick={() => setSubTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === 'years' && (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <form
            className="apple-card apple-form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              runAction(
                () => adminErpApi.createAcademicYear(schoolId, yearForm),
                'Academic year created.',
                () => {
                  setYearForm({ name: '', startDate: '', endDate: '', isCurrent: false });
                  return yearsQ.reload();
                }
              );
            }}
          >
            <div className="apple-field">
              <label htmlFor="ay-name">Year Name</label>
              <input id="ay-name" className="apple-input" required value={yearForm.name} onChange={(e) => setYearForm({ ...yearForm, name: e.target.value })} placeholder="2026-27" />
            </div>
            <div className="apple-field">
              <label htmlFor="ay-start">Start Date</label>
              <input id="ay-start" type="date" className="apple-input" required value={yearForm.startDate} onChange={(e) => setYearForm({ ...yearForm, startDate: e.target.value })} />
            </div>
            <div className="apple-field">
              <label htmlFor="ay-end">End Date</label>
              <input id="ay-end" type="date" className="apple-input" required value={yearForm.endDate} onChange={(e) => setYearForm({ ...yearForm, endDate: e.target.value })} />
            </div>
            <div className="apple-field" style={{ justifyContent: 'flex-end' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: '0.35rem' }}>
                <input type="checkbox" checked={yearForm.isCurrent} onChange={(e) => setYearForm({ ...yearForm, isCurrent: e.target.checked })} />
                Set as Current Year
              </label>
              <button type="submit" className="apple-btn apple-btn-primary">
                <Plus size={15} aria-hidden="true" /> Create Year
              </button>
            </div>
          </form>

          <div className="apple-card">
            <div style={{ marginBottom: '0.75rem' }}>
              <input className="apple-input" style={{ maxWidth: 260 }} placeholder="Search academic years..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            </div>
            {yearsQ.loading ? (
              <SkeletonRows />
            ) : years.length === 0 ? (
              <EmptyState icon={Calendar} title="No academic years" description="Create your first academic session above." />
            ) : (
              <div className="table-wrapper" tabIndex={0} role="region" aria-label="Academic years table">
                <table className="apple-table">
                  <thead>
                    <tr>
                      <th>Year</th>
                      <th>Dates</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {years.map((y) => (
                      <tr key={y.id}>
                        <td><strong>{y.name}</strong> {y.is_current && <span className="apple-pill apple-pill-info">Current</span>}</td>
                        <td>{String(y.start_date).slice(0, 10)} → {String(y.end_date).slice(0, 10)}</td>
                        <td><StatusPill status={y.status} /></td>
                        <td style={{ display: 'flex', gap: '0.4rem' }}>
                          {!y.is_current && (
                            <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => runAction(() => adminErpApi.updateAcademicYear(schoolId, y.id, { isCurrent: true, status: 'active' }), 'Set as current year.', yearsQ.reload)}>
                              Set Current
                            </button>
                          )}
                          <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => runAction(() => adminErpApi.updateAcademicYear(schoolId, y.id, { status: y.status === 'closed' ? 'active' : 'closed', isCurrent: false }), 'Academic year status updated.', yearsQ.reload)}>
                            {y.status === 'closed' ? 'Reopen' : 'Close Year'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <PaginationBar meta={yearsQ.data?.meta} onPageChange={setPage} />
          </div>
        </div>
      )}

      {subTab === 'classes' && (
        <div className="apple-grid-2">
          <div style={{ display: 'grid', gap: '1rem', alignContent: 'start' }}>
            <form
              className="apple-card apple-form-grid"
              onSubmit={(e) => {
                e.preventDefault();
                runAction(
                  () =>
                    adminErpApi.createClass(schoolId, {
                      name: classForm.name,
                      displayOrder:
                        classForm.displayOrder !== '' ? Number(classForm.displayOrder) : undefined,
                      academicYearId: classForm.academicYearId
                        ? Number(classForm.academicYearId)
                        : null,
                      allowStudentLogin: classForm.allowStudentLogin,
                    }),
                  'Class added.',
                  () => {
                    setClassForm({
                      name: '',
                      displayOrder: '',
                      academicYearId: '',
                      allowStudentLogin: false,
                    });
                    return Promise.all([classesQ.reload(), sectionsQ.reload()]);
                  }
                );
              }}
            >
              <div className="apple-field">
                <label htmlFor="cls-name">Class Name</label>
                <input
                  id="cls-name"
                  className="apple-input"
                  required
                  value={classForm.name}
                  onChange={(e) => setClassForm({ ...classForm, name: e.target.value })}
                  placeholder="Nursery, LKG, Class 1..."
                />
              </div>
              <div className="apple-field">
                <label htmlFor="cls-ord">Display Order</label>
                <input
                  id="cls-ord"
                  type="number"
                  min={0}
                  className="apple-input"
                  value={classForm.displayOrder}
                  onChange={(e) => setClassForm({ ...classForm, displayOrder: e.target.value })}
                  placeholder={String(classes.length + 1)}
                />
              </div>
              <div className="apple-field">
                <label htmlFor="cls-ay">Session (Optional)</label>
                <select
                  id="cls-ay"
                  className="apple-select"
                  value={classForm.academicYearId}
                  onChange={(e) => setClassForm({ ...classForm, academicYearId: e.target.value })}
                >
                  <option value="">All Sessions (School-wide)</option>
                  {years.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="apple-field" style={{ justifyContent: 'flex-end' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: '0.35rem' }}>
                  <input
                    type="checkbox"
                    checked={classForm.allowStudentLogin}
                    onChange={(e) => setClassForm({ ...classForm, allowStudentLogin: e.target.checked })}
                  />
                  Allow Student Login
                </label>
                <button type="submit" className="apple-btn apple-btn-primary">
                  <Plus size={15} aria-hidden="true" /> Add Class
                </button>
              </div>
            </form>

            {editingClass && (
              <form
                className="apple-card apple-form-grid"
                style={{ borderColor: 'var(--apple-accent)' }}
                onSubmit={(e) => {
                  e.preventDefault();
                  runAction(
                    () =>
                      adminErpApi.updateClass(schoolId, editingClass.id, {
                        name: editingClass.name,
                        displayOrder: Number(editingClass.displayOrder),
                        academicYearId: editingClass.academicYearId
                          ? Number(editingClass.academicYearId)
                          : null,
                        allowStudentLogin: Boolean(editingClass.allowStudentLogin),
                      }),
                    'Class updated.',
                    () => {
                      setEditingClass(null);
                      return Promise.all([classesQ.reload(), sectionsQ.reload()]);
                    }
                  );
                }}
              >
                <div className="apple-field">
                  <label htmlFor="edit-cls-name">Edit Class Name</label>
                  <input
                    id="edit-cls-name"
                    className="apple-input"
                    required
                    value={editingClass.name}
                    onChange={(e) => setEditingClass({ ...editingClass, name: e.target.value })}
                  />
                </div>
                <div className="apple-field">
                  <label htmlFor="edit-cls-ord">Order</label>
                  <input
                    id="edit-cls-ord"
                    type="number"
                    min={0}
                    className="apple-input"
                    required
                    value={editingClass.displayOrder}
                    onChange={(e) => setEditingClass({ ...editingClass, displayOrder: e.target.value })}
                  />
                </div>
                <div className="apple-field">
                  <label htmlFor="edit-cls-ay">Session</label>
                  <select
                    id="edit-cls-ay"
                    className="apple-select"
                    value={editingClass.academicYearId}
                    onChange={(e) => setEditingClass({ ...editingClass, academicYearId: e.target.value })}
                  >
                    <option value="">All Sessions</option>
                    {years.map((y) => (
                      <option key={y.id} value={y.id}>
                        {y.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="apple-field" style={{ justifyContent: 'flex-end' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: '0.35rem' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(editingClass.allowStudentLogin)}
                      onChange={(e) =>
                        setEditingClass({ ...editingClass, allowStudentLogin: e.target.checked })
                      }
                    />
                    Student Login
                  </label>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <button type="submit" className="apple-btn apple-btn-primary apple-btn-sm">
                      <Check size={14} aria-hidden="true" /> Save
                    </button>
                    <button
                      type="button"
                      className="apple-btn apple-btn-ghost apple-btn-sm"
                      onClick={() => setEditingClass(null)}
                    >
                      <X size={14} aria-hidden="true" /> Cancel
                    </button>
                  </div>
                </div>
              </form>
            )}

            <div className="apple-card">
              {classesQ.loading ? (
                <SkeletonRows />
              ) : classes.length === 0 ? (
                <EmptyState
                  icon={Layers}
                  title="No classes configured"
                  description="Add Nursery, LKG, UKG, or Class 1–12 above to define this school's academic structure."
                />
              ) : (
                <div className="table-wrapper" tabIndex={0} role="region" aria-label="Classes table">
                  <table className="apple-table">
                    <thead>
                      <tr>
                        <th>Order</th>
                        <th>Class</th>
                        <th>Sections</th>
                        <th>Students</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {classes.map((c, idx) => (
                        <tr key={c.id} style={c.is_active === false ? { opacity: 0.72 } : undefined}>
                          <td>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <button
                                type="button"
                                className="apple-btn apple-btn-ghost apple-btn-sm"
                                disabled={idx === 0}
                                aria-label={`Move ${c.name} up`}
                                onClick={() => {
                                  const next = moveId(classes, idx, -1);
                                  if (next) runAction(() => adminErpApi.reorderClasses(schoolId, next), 'Classes reordered.', () => Promise.all([classesQ.reload(), sectionsQ.reload()]));
                                }}
                              >
                                <ArrowUp size={13} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                className="apple-btn apple-btn-ghost apple-btn-sm"
                                disabled={idx === classes.length - 1}
                                aria-label={`Move ${c.name} down`}
                                onClick={() => {
                                  const next = moveId(classes, idx, 1);
                                  if (next) runAction(() => adminErpApi.reorderClasses(schoolId, next), 'Classes reordered.', () => Promise.all([classesQ.reload(), sectionsQ.reload()]));
                                }}
                              >
                                <ArrowDown size={13} aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                          <td>
                            <strong>{c.name}</strong>
                            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: 2 }}>
                              {c.academic_year_name && (
                                <span className="apple-pill apple-pill-info">{c.academic_year_name}</span>
                              )}
                              {c.allow_student_login && <span className="apple-pill">Student Login</span>}
                            </div>
                          </td>
                          <td>{c.active_section_count ?? c.section_count}/{c.section_count}</td>
                          <td>{c.student_count}</td>
                          <td><StatusPill status={c.is_active === false ? 'inactive' : 'active'} /></td>
                          <td>
                            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="apple-btn apple-btn-ghost apple-btn-sm"
                                aria-label={`Edit ${c.name}`}
                                onClick={() =>
                                  setEditingClass({
                                    id: c.id,
                                    name: c.name,
                                    displayOrder: c.display_order,
                                    academicYearId: c.academic_year_id || '',
                                    allowStudentLogin: Boolean(c.allow_student_login),
                                  })
                                }
                              >
                                <Pencil size={13} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                className="apple-btn apple-btn-ghost apple-btn-sm"
                                onClick={() =>
                                  runAction(
                                    () => adminErpApi.updateClass(schoolId, c.id, { isActive: c.is_active === false }),
                                    c.is_active === false ? `${c.name} activated.` : `${c.name} deactivated.`,
                                    () => Promise.all([classesQ.reload(), sectionsQ.reload()])
                                  )
                                }
                              >
                                {c.is_active === false ? 'Activate' : 'Deactivate'}
                              </button>
                              <button
                                type="button"
                                className="apple-btn apple-btn-ghost apple-btn-sm"
                                aria-label={`Delete ${c.name}`}
                                onClick={() =>
                                  setConfirmState({
                                    title: `Delete ${c.name}?`,
                                    message: 'Classes with linked sections, students, timetables, exams, or fees cannot be deleted (deactivate instead to preserve history).',
                                    onConfirm: () => runAction(() => adminErpApi.deleteClass(schoolId, c.id), 'Class deleted.', classesQ.reload),
                                  })
                                }
                              >
                                <Trash2 size={14} aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          <div style={{ display: 'grid', gap: '1rem', alignContent: 'start' }}>
            <form
              className="apple-card apple-form-grid"
              onSubmit={(e) => {
                e.preventDefault();
                runAction(
                  () =>
                    adminErpApi.createSection(schoolId, {
                      classId: Number(sectionForm.classId),
                      name: sectionForm.name,
                      capacity: sectionForm.capacity ? Number(sectionForm.capacity) : null,
                      classTeacherId: sectionForm.classTeacherId ? Number(sectionForm.classTeacherId) : null,
                    }),
                  'Section added.',
                  () => {
                    setSectionForm({ ...sectionForm, name: '' });
                    return Promise.all([sectionsQ.reload(), classesQ.reload()]);
                  }
                );
              }}
            >
              <div className="apple-field">
                <label htmlFor="sec-cls">Class</label>
                <select
                  id="sec-cls"
                  className="apple-select"
                  required
                  value={sectionForm.classId}
                  onChange={(e) => setSectionForm({ ...sectionForm, classId: e.target.value })}
                >
                  <option value="">{activeClasses.length === 0 ? 'Add an active class first' : 'Select class'}</option>
                  {activeClasses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="apple-field">
                <label htmlFor="sec-name">Section Name (up to 50 chars)</label>
                <input
                  id="sec-name"
                  className="apple-input"
                  required
                  maxLength={50}
                  placeholder="A, Blue, Commerce-A, Computer Science"
                  value={sectionForm.name}
                  onChange={(e) => setSectionForm({ ...sectionForm, name: e.target.value })}
                />
              </div>
              <div className="apple-field">
                <label htmlFor="sec-cap">Capacity</label>
                <input
                  id="sec-cap"
                  type="number"
                  min={1}
                  className="apple-input"
                  value={sectionForm.capacity}
                  onChange={(e) => setSectionForm({ ...sectionForm, capacity: e.target.value })}
                />
              </div>
              <div className="apple-field">
                <label htmlFor="sec-tch">Class Teacher</label>
                <select
                  id="sec-tch"
                  className="apple-select"
                  value={sectionForm.classTeacherId}
                  onChange={(e) => setSectionForm({ ...sectionForm, classTeacherId: e.target.value })}
                >
                  <option value="">Unassigned</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name || t.full_name} ({t.employee_code})
                    </option>
                  ))}
                </select>
              </div>
              <div className="apple-field" style={{ justifyContent: 'flex-end' }}>
                <button type="submit" className="apple-btn apple-btn-primary" disabled={activeClasses.length === 0}>
                  <Plus size={15} aria-hidden="true" /> Add Section
                </button>
              </div>
            </form>

            {editingSection && (
              <form
                className="apple-card apple-form-grid"
                style={{ borderColor: 'var(--apple-accent)' }}
                onSubmit={(e) => {
                  e.preventDefault();
                  runAction(
                    () =>
                      adminErpApi.updateSection(schoolId, editingSection.id, {
                        name: editingSection.name,
                        capacity: editingSection.capacity ? Number(editingSection.capacity) : null,
                        displayOrder: Number(editingSection.displayOrder),
                        classTeacherId: editingSection.classTeacherId
                          ? Number(editingSection.classTeacherId)
                          : null,
                      }),
                    'Section updated.',
                    () => {
                      setEditingSection(null);
                      return sectionsQ.reload();
                    }
                  );
                }}
              >
                <div className="apple-field">
                  <label htmlFor="edit-sec-name">Edit Section Name ({editingSection.className})</label>
                  <input
                    id="edit-sec-name"
                    className="apple-input"
                    required
                    maxLength={50}
                    value={editingSection.name}
                    onChange={(e) => setEditingSection({ ...editingSection, name: e.target.value })}
                  />
                </div>
                <div className="apple-field">
                  <label htmlFor="edit-sec-cap">Capacity</label>
                  <input
                    id="edit-sec-cap"
                    type="number"
                    min={1}
                    className="apple-input"
                    value={editingSection.capacity}
                    onChange={(e) => setEditingSection({ ...editingSection, capacity: e.target.value })}
                  />
                </div>
                <div className="apple-field">
                  <label htmlFor="edit-sec-ord">Order</label>
                  <input
                    id="edit-sec-ord"
                    type="number"
                    min={0}
                    className="apple-input"
                    value={editingSection.displayOrder}
                    onChange={(e) => setEditingSection({ ...editingSection, displayOrder: e.target.value })}
                  />
                </div>
                <div className="apple-field" style={{ justifyContent: 'flex-end' }}>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <button type="submit" className="apple-btn apple-btn-primary apple-btn-sm">
                      <Check size={14} aria-hidden="true" /> Save
                    </button>
                    <button
                      type="button"
                      className="apple-btn apple-btn-ghost apple-btn-sm"
                      onClick={() => setEditingSection(null)}
                    >
                      <X size={14} aria-hidden="true" /> Cancel
                    </button>
                  </div>
                </div>
              </form>
            )}

            <div className="apple-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', gap: '0.5rem', flexWrap: 'wrap' }}>
                <select
                  aria-label="Filter sections by class"
                  className="apple-select"
                  style={{ maxWidth: 220 }}
                  value={sectionClassFilter}
                  onChange={(e) => setSectionClassFilter(e.target.value)}
                >
                  <option value="">All Classes ({sections.length} sections)</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.section_count})
                    </option>
                  ))}
                </select>
              </div>

              {sectionsQ.loading ? (
                <SkeletonRows />
              ) : filteredSections.length === 0 ? (
                <EmptyState
                  icon={Layers}
                  title="No sections configured"
                  description="Add sections (e.g. A, B, Red, Commerce-A, or Computer Science) for this class above."
                />
              ) : (
                <div className="table-wrapper" tabIndex={0} role="region" aria-label="Sections table">
                  <table className="apple-table">
                    <thead>
                      <tr>
                        <th>Order</th>
                        <th>Class • Section</th>
                        <th>Cap.</th>
                        <th>Class Teacher</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredSections.map((s) => {
                        const classSections = sections.filter((item) => item.class_id === s.class_id);
                        const idxInClass = classSections.findIndex((item) => item.id === s.id);
                        return (
                          <tr key={s.id} style={s.is_active === false ? { opacity: 0.72 } : undefined}>
                            <td>
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <button
                                  type="button"
                                  className="apple-btn apple-btn-ghost apple-btn-sm"
                                  disabled={idxInClass <= 0}
                                  aria-label={`Move ${s.class_name} ${s.name} up`}
                                  onClick={() => {
                                    const next = moveId(classSections, idxInClass, -1);
                                    if (next) runAction(() => adminErpApi.reorderSections(schoolId, s.class_id, next), 'Sections reordered.', sectionsQ.reload);
                                  }}
                                >
                                  <ArrowUp size={13} aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  className="apple-btn apple-btn-ghost apple-btn-sm"
                                  disabled={idxInClass < 0 || idxInClass >= classSections.length - 1}
                                  aria-label={`Move ${s.class_name} ${s.name} down`}
                                  onClick={() => {
                                    const next = moveId(classSections, idxInClass, 1);
                                    if (next) runAction(() => adminErpApi.reorderSections(schoolId, s.class_id, next), 'Sections reordered.', sectionsQ.reload);
                                  }}
                                >
                                  <ArrowDown size={13} aria-hidden="true" />
                                </button>
                              </div>
                            </td>
                            <td>
                              <strong>{s.class_name} • {s.name}</strong>
                            </td>
                            <td>{s.capacity || '—'}</td>
                            <td>
                              <select
                                aria-label={`Class teacher for ${s.class_name} ${s.name}`}
                                className="apple-select"
                                value={s.class_teacher_id || ''}
                                onChange={(e) =>
                                  runAction(
                                    () =>
                                      adminErpApi.updateSection(schoolId, s.id, {
                                        classTeacherId: e.target.value ? Number(e.target.value) : null,
                                      }),
                                    'Class teacher updated.',
                                    sectionsQ.reload
                                  )
                                }
                              >
                                <option value="">Unassigned</option>
                                {teachers.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.name || t.full_name}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td><StatusPill status={s.is_active === false ? 'inactive' : 'active'} /></td>
                            <td>
                              <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                                <button
                                  type="button"
                                  className="apple-btn apple-btn-ghost apple-btn-sm"
                                  aria-label={`Edit ${s.class_name} ${s.name}`}
                                  onClick={() =>
                                    setEditingSection({
                                      id: s.id,
                                      className: s.class_name,
                                      name: s.name,
                                      capacity: s.capacity || '',
                                      displayOrder: s.display_order ?? 1,
                                      classTeacherId: s.class_teacher_id || '',
                                    })
                                  }
                                >
                                  <Pencil size={13} aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  className="apple-btn apple-btn-ghost apple-btn-sm"
                                  onClick={() =>
                                    runAction(
                                      () => adminErpApi.updateSection(schoolId, s.id, { isActive: s.is_active === false }),
                                      s.is_active === false ? 'Section activated.' : 'Section deactivated.',
                                      () => Promise.all([sectionsQ.reload(), classesQ.reload()])
                                    )
                                  }
                                >
                                  {s.is_active === false ? 'Activate' : 'Deactivate'}
                                </button>
                                <button
                                  type="button"
                                  className="apple-btn apple-btn-ghost apple-btn-sm"
                                  aria-label={`Delete ${s.class_name} ${s.name}`}
                                  onClick={() =>
                                    setConfirmState({
                                      title: `Delete section ${s.class_name} • ${s.name}?`,
                                      message: 'Sections with student enrollments, timetables, homework, or mappings cannot be deleted (deactivate instead).',
                                      onConfirm: () =>
                                        runAction(
                                          () => adminErpApi.deleteSection(schoolId, s.id),
                                          'Section deleted.',
                                          () => Promise.all([sectionsQ.reload(), classesQ.reload()])
                                        ),
                                    })
                                  }
                                >
                                  <Trash2 size={14} aria-hidden="true" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === 'subjects' && (
        <div className="apple-grid-2">
          <div style={{ display: 'grid', gap: '1rem', alignContent: 'start' }}>
            <form
              className="apple-card apple-form-grid"
              onSubmit={(e) => {
                e.preventDefault();
                runAction(() => adminErpApi.createSubject(schoolId, subjectForm), 'Subject created.', () => {
                  setSubjectForm({ name: '', code: '' });
                  return subjectsQ.reload();
                });
              }}
            >
              <div className="apple-field"><label>Subject Name</label><input className="apple-input" required value={subjectForm.name} onChange={(e) => setSubjectForm({ ...subjectForm, name: e.target.value })} placeholder="Mathematics" /></div>
              <div className="apple-field"><label>Code</label><input className="apple-input" value={subjectForm.code} onChange={(e) => setSubjectForm({ ...subjectForm, code: e.target.value.toUpperCase() })} placeholder="MATH" /></div>
              <div className="apple-field" style={{ justifyContent: 'flex-end' }}><button type="submit" className="apple-btn apple-btn-primary">Add Subject</button></div>
            </form>
            <div className="apple-card">
              <div className="table-wrapper" tabIndex={0} role="region" aria-label="Subjects list">
                <table className="apple-table">
                  <thead><tr><th>Name</th><th>Code</th><th>Action</th></tr></thead>
                  <tbody>
                    {subjects.map((sub) => (
                      <tr key={sub.id}>
                        <td><strong>{sub.name}</strong></td>
                        <td>{sub.code || '—'}</td>
                        <td><button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => runAction(() => adminErpApi.deleteSubject(schoolId, sub.id), 'Subject deleted.', subjectsQ.reload)}><Trash2 size={14} aria-hidden="true" /></button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gap: '1rem', alignContent: 'start' }}>
            <form
              className="apple-card apple-form-grid"
              onSubmit={(e) => {
                e.preventDefault();
                runAction(
                  () =>
                    adminErpApi.upsertClassSubject(schoolId, {
                      academicYearId: Number(mapForm.academicYearId),
                      classId: Number(mapForm.classId),
                      sectionId: mapForm.sectionId ? Number(mapForm.sectionId) : null,
                      subjectId: Number(mapForm.subjectId),
                      teacherId: mapForm.teacherId ? Number(mapForm.teacherId) : null,
                    }),
                  'Class-subject mapping saved.',
                  mappingsQ.reload
                );
              }}
            >
              <div className="apple-field">
                <label>Year</label>
                <select className="apple-select" required value={mapForm.academicYearId} onChange={(e) => setMapForm({ ...mapForm, academicYearId: e.target.value })}>
                  <option value="">Select Year</option>
                  {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
                </select>
              </div>
              <div className="apple-field">
                <label>Class</label>
                <select className="apple-select" required value={mapForm.classId} onChange={(e) => setMapForm({ ...mapForm, classId: e.target.value })}>
                  <option value="">Select Class</option>
                  {activeClasses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="apple-field">
                <label>Subject</label>
                <select className="apple-select" required value={mapForm.subjectId} onChange={(e) => setMapForm({ ...mapForm, subjectId: e.target.value })}>
                  <option value="">Select Subject</option>
                  {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div className="apple-field">
                <label>Subject Teacher</label>
                <select className="apple-select" value={mapForm.teacherId} onChange={(e) => setMapForm({ ...mapForm, teacherId: e.target.value })}>
                  <option value="">Select Teacher</option>
                  {teachers.map((t) => <option key={t.id} value={t.id}>{t.name || t.full_name}</option>)}
                </select>
              </div>
              <div className="apple-field" style={{ justifyContent: 'flex-end' }}><button type="submit" className="apple-btn apple-btn-primary">Assign Subject</button></div>
            </form>
            <div className="apple-card">
              <div className="table-wrapper" tabIndex={0} role="region" aria-label="Class subject mappings">
                <table className="apple-table">
                  <thead><tr><th>Class</th><th>Subject</th><th>Teacher</th><th>Action</th></tr></thead>
                  <tbody>
                    {mappings.map((m) => (
                      <tr key={m.id}>
                        <td>{m.class_name} {m.section_name ? `• ${m.section_name}` : ''}</td>
                        <td><strong>{m.subject_name}</strong></td>
                        <td>{m.teacher_name || 'Unassigned'}</td>
                        <td><button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => runAction(() => adminErpApi.deleteClassSubject(schoolId, m.id), 'Mapping removed.', mappingsQ.reload)}><Trash2 size={14} aria-hidden="true" /></button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'grading' && (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <form
            className="apple-card apple-form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              runAction(
                () =>
                  adminErpApi.createGradingScale(schoolId, {
                    name: scaleForm.name,
                    isDefault: scaleForm.isDefault,
                    bands: [
                      { minPercentage: 91, maxPercentage: 100, gradeLabel: 'A1', gradePoint: 10, remarks: 'Outstanding' },
                      { minPercentage: 81, maxPercentage: 90.99, gradeLabel: 'A2', gradePoint: 9, remarks: 'Excellent' },
                      { minPercentage: 71, maxPercentage: 80.99, gradeLabel: 'B1', gradePoint: 8, remarks: 'Very Good' },
                      { minPercentage: 61, maxPercentage: 70.99, gradeLabel: 'B2', gradePoint: 7, remarks: 'Good' },
                      { minPercentage: 51, maxPercentage: 60.99, gradeLabel: 'C1', gradePoint: 6, remarks: 'Above Avg' },
                      { minPercentage: 41, maxPercentage: 50.99, gradeLabel: 'C2', gradePoint: 5, remarks: 'Average' },
                      { minPercentage: 33, maxPercentage: 40.99, gradeLabel: 'D', gradePoint: 4, remarks: 'Pass' },
                      { minPercentage: 0, maxPercentage: 32.99, gradeLabel: 'E', gradePoint: 0, remarks: 'Needs Improvement' },
                    ],
                  }),
                'Grading scale created with standard CBSE A1–E bands.',
                scalesQ.reload
              );
            }}
          >
            <div className="apple-field"><label>Scale Name</label><input className="apple-input" required value={scaleForm.name} onChange={(e) => setScaleForm({ ...scaleForm, name: e.target.value })} /></div>
            <div className="apple-field" style={{ justifyContent: 'flex-end' }}>
              <button type="submit" className="apple-btn apple-btn-primary">Create Default Grading Scale (A1–E)</button>
            </div>
          </form>
          <div className="apple-grid-2">
            {(scalesQ.data || []).map((sc) => (
              <div key={sc.id} className="apple-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
                  <strong>{sc.name}</strong>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    {sc.is_default && <StatusPill status="active" />}
                    <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => runAction(() => adminErpApi.deleteGradingScale(schoolId, sc.id), 'Scale deleted.', scalesQ.reload)}>Delete</button>
                  </div>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                  {(sc.bands || []).map((b) => (
                    <span key={b.id} className="apple-pill">{b.grade_label}: {b.min_percentage}–{b.max_percentage}%</span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'calendar' && (
        <div className="apple-grid-2">
          <div className="apple-card">
            <h2 style={{ margin: '0 0 0.75rem', fontSize: '1.05rem', fontFamily: 'var(--apple-font)' }}>School Working Days</h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginBottom: '1rem' }}>
              {WEEKDAYS.map(([num, label]) => {
                const active = workingDays.includes(num);
                return (
                  <button
                    key={num}
                    type="button"
                    className={`apple-btn apple-btn-sm ${active ? 'apple-btn-primary' : 'apple-btn-ghost'}`}
                    onClick={() => {
                      const next = active ? workingDays.filter((d) => d !== num) : [...workingDays, num].sort((a, b) => a - b);
                      if (next.length > 0) runAction(() => adminErpApi.updateWorkingDays(schoolId, { workingDays: next }), 'Working days saved.', workingQ.reload);
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <form
              className="apple-form-grid"
              onSubmit={(e) => {
                e.preventDefault();
                runAction(() => adminErpApi.createHoliday(schoolId, { ...holidayForm, academicYearId: Number(holidayForm.academicYearId) }), 'Holiday added.', () => {
                  setHolidayForm({ academicYearId: years[0]?.id || '', title: '', holidayType: 'public', startDate: '', endDate: '' });
                  return holidaysQ.reload();
                });
              }}
            >
              <div className="apple-field">
                <label>Year</label>
                <select className="apple-select" required value={holidayForm.academicYearId} onChange={(e) => setHolidayForm({ ...holidayForm, academicYearId: e.target.value })}>
                  <option value="">Select Year</option>
                  {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
                </select>
              </div>
              <div className="apple-field"><label>Holiday Title</label><input className="apple-input" required value={holidayForm.title} onChange={(e) => setHolidayForm({ ...holidayForm, title: e.target.value })} placeholder="Diwali Vacation" /></div>
              <div className="apple-field"><label>Start Date</label><input type="date" className="apple-input" required value={holidayForm.startDate} onChange={(e) => setHolidayForm({ ...holidayForm, startDate: e.target.value })} /></div>
              <div className="apple-field"><label>End Date</label><input type="date" className="apple-input" required value={holidayForm.endDate} onChange={(e) => setHolidayForm({ ...holidayForm, endDate: e.target.value })} /></div>
              <div className="apple-field" style={{ justifyContent: 'flex-end' }}><button type="submit" className="apple-btn apple-btn-primary">Add Holiday</button></div>
            </form>
          </div>

          <div className="apple-card">
            <h2 style={{ margin: '0 0 0.75rem', fontSize: '1.05rem', fontFamily: 'var(--apple-font)' }}>Holidays Calendar</h2>
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Holidays calendar">
              <table className="apple-table">
                <thead><tr><th>Title</th><th>Type</th><th>Dates</th><th>Action</th></tr></thead>
                <tbody>
                  {(holidaysQ.data?.items || []).map((h) => (
                    <tr key={h.id}>
                      <td><strong>{h.title}</strong></td>
                      <td><StatusPill status={h.holiday_type} /></td>
                      <td>{String(h.start_date).slice(0, 10)} → {String(h.end_date).slice(0, 10)}</td>
                      <td><button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => runAction(() => adminErpApi.deleteHoliday(schoolId, h.id), 'Holiday removed.', holidaysQ.reload)}>Remove</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        destructive
        confirmLabel="Delete"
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
