import { useEffect, useState } from 'react';
import { Lock, Printer, Unlock } from 'lucide-react';
import { adminErpApi } from '../../api/adminErpApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useAdminQuery } from '../../hooks/useAdminQuery.js';
import { SectionHeader, StatusPill } from './AdminUiPrimitives.jsx';

export default function Phase6ExamsResults({ schoolId }) {
  const { pushToast } = useToast();
  const [subTab, setSubTab] = useState('exams');
  const [selectedExamId, setSelectedExamId] = useState('');
  const [classId, setClassId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [marksInputs, setMarksInputs] = useState({});
  const [selectedCard, setSelectedCard] = useState(null);

  const yearsQ = useAdminQuery(() => adminErpApi.listAcademicYears(schoolId, { limit: 20 }), [schoolId]);
  const classesQ = useAdminQuery(() => adminErpApi.listClasses(schoolId, { limit: 100, activeOnly: 'true' }), [schoolId]);
  const subjectsQ = useAdminQuery(() => adminErpApi.listSubjects(schoolId, { limit: 100 }), [schoolId]);
  const examsQ = useAdminQuery(() => adminErpApi.listExams(schoolId, { limit: 50 }), [schoolId]);

  const years = yearsQ.data?.items || [];
  const classes = classesQ.data?.items || [];
  const subjects = subjectsQ.data?.items || [];
  const exams = examsQ.data?.items || [];

  const activeExamId = selectedExamId || exams[0]?.id || '';
  const activeClassId = classId || classes[0]?.id || '';
  const activeSubjectId = subjectId || subjects[0]?.id || '';

  const scheduleQ = useAdminQuery(
    () => (activeExamId ? adminErpApi.listExamSchedule(schoolId, activeExamId) : Promise.resolve({ data: [] })),
    [schoolId, activeExamId]
  );
  const sheetQ = useAdminQuery(
    () =>
      activeExamId && activeClassId && activeSubjectId
        ? adminErpApi.getMarksSheet(schoolId, activeExamId, { classId: activeClassId, subjectId: activeSubjectId })
        : Promise.resolve({ data: { rows: [] } }),
    [schoolId, activeExamId, activeClassId, activeSubjectId]
  );
  const resultsQ = useAdminQuery(
    () => (activeExamId ? adminErpApi.getExamResults(schoolId, activeExamId, { classId: activeClassId }) : Promise.resolve({ data: { results: [] } })),
    [schoolId, activeExamId, activeClassId]
  );

  const [examForm, setExamForm] = useState({ academicYearId: '', name: '', examType: 'midterm', startDate: '', endDate: '' });
  const [schedForm, setSchedForm] = useState({ classId: '', subjectId: '', examDate: '', startTime: '09:30', endTime: '12:30', maxMarks: 100, passingMarks: 33, roomNumber: '' });

  useEffect(() => {
    const map = {};
    (sheetQ.data?.rows || []).forEach((r) => {
      map[r.student_id] = {
        marksObtained: r.marks_obtained ?? '',
        isAbsent: Boolean(r.is_absent),
      };
    });
    setMarksInputs(map);
  }, [sheetQ.data]);

  async function run(fn, msg, reloadFn) {
    try {
      await fn();
      pushToast(msg);
      await reloadFn?.();
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    }
  }

  return (
    <div>
      <SectionHeader
        title="Exams, Schedule & Report Cards"
        subtitle="Create exam terms, schedule subjects, lock/unlock marks entry, compute rank/grade, publish results & print report cards."
      />

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', marginBottom: '0.9rem' }}>
        <select aria-label="Select exam" className="apple-select" style={{ maxWidth: 240 }} value={activeExamId} onChange={(e) => setSelectedExamId(e.target.value)}>
          <option value="">Select Exam</option>
          {exams.map((ex) => <option key={ex.id} value={ex.id}>{ex.name} ({ex.academic_year_name})</option>)}
        </select>
        <select aria-label="Select class" className="apple-select" style={{ maxWidth: 180 }} value={activeClassId} onChange={(e) => setClassId(e.target.value)}>
          {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>

      <div className="apple-tabs" role="tablist">
        {[
          ['exams', 'Exam Terms & Lock/Publish'],
          ['schedule', 'Exam Schedule'],
          ['marks', 'Marks Entry Sheet'],
          ['results', 'Results & Report Card PDF'],
        ].map(([id, label]) => (
          <button key={id} type="button" role="tab" className="apple-tab-btn" aria-selected={subTab === id} onClick={() => setSubTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {subTab === 'exams' && (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <form
            className="apple-card apple-form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => adminErpApi.createExam(schoolId, examForm), 'Exam term created.', examsQ.reload);
            }}
          >
            <div className="apple-field"><label>Academic Year</label><select className="apple-select" required value={examForm.academicYearId} onChange={(e) => setExamForm({ ...examForm, academicYearId: e.target.value })}><option value="">Select</option>{years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</select></div>
            <div className="apple-field"><label>Exam Name</label><input className="apple-input" required value={examForm.name} onChange={(e) => setExamForm({ ...examForm, name: e.target.value })} placeholder="Term 1 Final" /></div>
            <div className="apple-field"><label>Type</label><select className="apple-select" value={examForm.examType} onChange={(e) => setExamForm({ ...examForm, examType: e.target.value })}><option value="unit_test">Unit Test</option><option value="midterm">Midterm</option><option value="final">Final</option><option value="practical">Practical</option></select></div>
            <div className="apple-field"><label>Start Date</label><input type="date" className="apple-input" required value={examForm.startDate} onChange={(e) => setExamForm({ ...examForm, startDate: e.target.value })} /></div>
            <div className="apple-field"><label>End Date</label><input type="date" className="apple-input" required value={examForm.endDate} onChange={(e) => setExamForm({ ...examForm, endDate: e.target.value })} /></div>
            <div className="apple-field" style={{ justifyContent: 'flex-end' }}><button type="submit" className="apple-btn apple-btn-primary">Create Exam</button></div>
          </form>

          <div className="apple-card">
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Exam terms">
              <table className="apple-table">
                <thead><tr><th>Exam</th><th>Window</th><th>Marks Entry</th><th>Published</th><th>Actions</th></tr></thead>
                <tbody>
                  {exams.map((ex) => (
                    <tr key={ex.id}>
                      <td><strong>{ex.name}</strong> ({ex.exam_type})</td>
                      <td>{String(ex.start_date).slice(0, 10)} → {String(ex.end_date).slice(0, 10)}</td>
                      <td><StatusPill status={ex.marks_locked ? 'locked' : 'open'} /></td>
                      <td><StatusPill status={ex.is_published ? 'published' : 'draft'} /></td>
                      <td style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                        <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => run(() => adminErpApi.updateExamState(schoolId, ex.id, { marksLocked: !ex.marks_locked }), ex.marks_locked ? 'Marks unlocked.' : 'Marks locked.', examsQ.reload)}>
                          {ex.marks_locked ? <><Unlock size={13} aria-hidden="true" /> Unlock Marks</> : <><Lock size={13} aria-hidden="true" /> Lock Marks</>}
                        </button>
                        <button type="button" className="apple-btn apple-btn-primary apple-btn-sm" onClick={() => run(() => adminErpApi.updateExamState(schoolId, ex.id, { isPublished: !ex.is_published }), ex.is_published ? 'Results unpublished.' : 'Results published!', examsQ.reload)}>
                          {ex.is_published ? 'Unpublish' : 'Publish Results'}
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

      {subTab === 'schedule' && (
        <div className="apple-grid-2">
          <form
            className="apple-card apple-form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => adminErpApi.saveExamSchedule(schoolId, activeExamId, { ...schedForm, classId: schedForm.classId || activeClassId }), 'Exam date sheet saved.', scheduleQ.reload);
            }}
          >
            <div className="apple-field"><label>Class</label><select className="apple-select" required value={schedForm.classId || activeClassId} onChange={(e) => setSchedForm({ ...schedForm, classId: e.target.value })}>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
            <div className="apple-field"><label>Subject</label><select className="apple-select" required value={schedForm.subjectId} onChange={(e) => setSchedForm({ ...schedForm, subjectId: e.target.value })}><option value="">Select</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
            <div className="apple-field"><label>Exam Date</label><input type="date" className="apple-input" required value={schedForm.examDate} onChange={(e) => setSchedForm({ ...schedForm, examDate: e.target.value })} /></div>
            <div className="apple-field"><label>Max Marks</label><input type="number" className="apple-input" value={schedForm.maxMarks} onChange={(e) => setSchedForm({ ...schedForm, maxMarks: Number(e.target.value) })} /></div>
            <div className="apple-field"><label>Room</label><input className="apple-input" value={schedForm.roomNumber} onChange={(e) => setSchedForm({ ...schedForm, roomNumber: e.target.value })} /></div>
            <div className="apple-field" style={{ justifyContent: 'flex-end' }}><button type="submit" className="apple-btn apple-btn-primary" disabled={!activeExamId}>Save Paper</button></div>
          </form>

          <div className="apple-card">
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Exam timetable">
              <table className="apple-table">
                <thead><tr><th>Date</th><th>Class</th><th>Subject</th><th>Max / Pass</th><th>Room</th></tr></thead>
                <tbody>
                  {(scheduleQ.data || []).map((es) => (
                    <tr key={es.id}>
                      <td>{String(es.exam_date).slice(0, 10)}</td>
                      <td>{es.class_name}</td>
                      <td><strong>{es.subject_name}</strong></td>
                      <td>{es.max_marks} / {es.passing_marks}</td>
                      <td>{es.room_number || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'marks' && (
        <div className="apple-card">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', justifyContent: 'space-between', marginBottom: '0.9rem' }}>
            <select aria-label="Subject for marks entry" className="apple-select" style={{ maxWidth: 240 }} value={activeSubjectId} onChange={(e) => setSubjectId(e.target.value)}>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <button
              type="button"
              className="apple-btn apple-btn-primary"
              disabled={sheetQ.data?.exam?.marks_locked}
              onClick={() => {
                const rows = sheetQ.data?.rows || [];
                run(
                  () =>
                    adminErpApi.saveBulkMarks(schoolId, activeExamId, {
                      classId: Number(activeClassId),
                      subjectId: Number(activeSubjectId),
                      maxMarks: 100,
                      entries: rows.map((r) => {
                        const val = marksInputs[r.student_id] || { marksObtained: 0, isAbsent: false };
                        return {
                          studentId: r.student_id,
                          isAbsent: Boolean(val.isAbsent),
                          marksObtained: val.isAbsent ? null : Number(val.marksObtained || 0),
                        };
                      }),
                    }),
                  'Marks saved cleanly.',
                  () => Promise.all([sheetQ.reload(), resultsQ.reload()])
                );
              }}
            >
              {sheetQ.data?.exam?.marks_locked ? 'Marks Locked' : 'Save Bulk Marks (Out of 100)'}
            </button>
          </div>
          <div className="table-wrapper" tabIndex={0} role="region" aria-label="Marks entry table">
            <table className="apple-table">
              <thead><tr><th>Scholar No</th><th>Student</th><th>Absent</th><th>Marks Obtained</th></tr></thead>
              <tbody>
                {(sheetQ.data?.rows || []).map((r) => {
                  const cur = marksInputs[r.student_id] || { marksObtained: '', isAbsent: false };
                  return (
                    <tr key={r.student_id}>
                      <td><code>{r.scholar_number}</code></td>
                      <td><strong>{r.full_name}</strong></td>
                      <td>
                        <input
                          type="checkbox"
                          checked={Boolean(cur.isAbsent)}
                          onChange={(e) => setMarksInputs({ ...marksInputs, [r.student_id]: { ...cur, isAbsent: e.target.checked } })}
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          className="apple-input"
                          style={{ maxWidth: 120 }}
                          disabled={Boolean(cur.isAbsent) || sheetQ.data?.exam?.marks_locked}
                          value={cur.marksObtained}
                          onChange={(e) => setMarksInputs({ ...marksInputs, [r.student_id]: { ...cur, marksObtained: e.target.value } })}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'results' && (
        <div style={{ display: 'grid', gap: '1rem' }}>
          {selectedCard && (
            <div className="apple-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0, fontFamily: 'var(--apple-font)' }}>Report Card — {selectedCard.fullName}</h2>
                <button type="button" className="apple-btn apple-btn-primary apple-btn-sm no-print" onClick={() => window.print()}><Printer size={14} aria-hidden="true" /> Print Report Card PDF</button>
              </div>
              <p>Scholar No: <code>{selectedCard.scholarNumber}</code> • {selectedCard.className} {selectedCard.sectionName} • Rank #{selectedCard.rank}</p>
              <table className="apple-table">
                <thead><tr><th>Subject</th><th>Obtained</th><th>Max</th></tr></thead>
                <tbody>
                  {selectedCard.subjects.map((s) => (
                    <tr key={s.subjectName}><td>{s.subjectName}</td><td>{s.isAbsent ? 'ABS' : s.marksObtained}</td><td>{s.maxMarks}</td></tr>
                  ))}
                </tbody>
              </table>
              <p style={{ fontWeight: 700, marginTop: '0.75rem' }}>
                Total: {selectedCard.totalObtained} / {selectedCard.totalMax} • {selectedCard.percentage}% • Grade {selectedCard.grade} ({selectedCard.resultStatus})
              </p>
            </div>
          )}

          <div className="apple-card">
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Processed results">
              <table className="apple-table">
                <thead><tr><th>Rank</th><th>Student</th><th>Total</th><th>%</th><th>Grade</th><th>Status</th><th>Report Card</th></tr></thead>
                <tbody>
                  {(resultsQ.data?.results || []).map((res) => (
                    <tr key={res.studentId}>
                      <td><strong>#{res.rank}</strong></td>
                      <td>{res.fullName} ({res.scholarNumber})</td>
                      <td>{res.totalObtained} / {res.totalMax}</td>
                      <td>{res.percentage}%</td>
                      <td><strong>{res.grade}</strong></td>
                      <td><StatusPill status={res.resultStatus} /></td>
                      <td><button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => setSelectedCard(res)}>Open Card</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
