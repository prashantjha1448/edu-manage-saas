import { useState } from 'react';
import { Clock, Trash2, UserCheck } from 'lucide-react';
import { adminErpApi } from '../../api/adminErpApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useAdminQuery } from '../../hooks/useAdminQuery.js';
import { SectionHeader } from './AdminUiPrimitives.jsx';

const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export default function Phase5TimetableBuilder({ schoolId }) {
  const { pushToast } = useToast();
  const [subTab, setSubTab] = useState('slots');

  const yearsQ = useAdminQuery(() => adminErpApi.listAcademicYears(schoolId, { limit: 20 }), [schoolId]);
  const classesQ = useAdminQuery(() => adminErpApi.listClasses(schoolId, { limit: 100, activeOnly: 'true' }), [schoolId]);
  const sectionsQ = useAdminQuery(() => adminErpApi.listSections(schoolId, { limit: 200, activeOnly: 'true' }), [schoolId]);
  const subjectsQ = useAdminQuery(() => adminErpApi.listSubjects(schoolId, { limit: 100 }), [schoolId]);
  const teachersQ = useAdminQuery(() => adminErpApi.listTeachers(schoolId, { limit: 100 }), [schoolId]);
  const periodsQ = useAdminQuery(() => adminErpApi.listPeriods(schoolId), [schoolId]);
  const slotsQ = useAdminQuery(() => adminErpApi.listTimetableSlots(schoolId), [schoolId]);
  const subsQ = useAdminQuery(() => adminErpApi.listSubstitutes(schoolId), [schoolId]);

  const [periodForm, setPeriodForm] = useState({ periodNumber: 1, label: 'Period 1', startTime: '08:30', endTime: '09:15', isBreak: false });
  const [slotForm, setSlotForm] = useState({ academicYearId: '', classId: '', sectionId: '', subjectId: '', teacherId: '', dayOfWeek: 1, periodNumber: 1, startTime: '08:30', endTime: '09:15', roomNumber: '' });
  const [subForm, setSubForm] = useState({ timetableId: '', substituteDate: new Date().toISOString().slice(0, 10), substituteTeacherId: '', reason: '' });

  const years = yearsQ.data?.items || [];
  const classes = classesQ.data?.items || [];
  const sections = sectionsQ.data?.items || [];
  const subjects = subjectsQ.data?.items || [];
  const teachers = teachersQ.data?.items || teachersQ.data || [];
  const slots = slotsQ.data || [];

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
        title="Timetable & Substitute Teachers"
        subtitle="Configure bell period timings, assign class timetable slots with automatic teacher & room clash detection, and manage daily substitutions."
      />

      <div className="apple-tabs" role="tablist">
        {[
          ['slots', 'Class Timetable Slots'],
          ['periods', 'Period Bell Timings'],
          ['substitutes', 'Substitute Teachers'],
        ].map(([id, label]) => (
          <button key={id} type="button" role="tab" className="apple-tab-btn" aria-selected={subTab === id} onClick={() => setSubTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {subTab === 'periods' && (
        <div className="apple-grid-2">
          <form
            className="apple-card apple-form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => adminErpApi.upsertPeriod(schoolId, periodForm), 'Period timing saved.', periodsQ.reload);
            }}
          >
            <div className="apple-field"><label>Period #</label><input type="number" min={1} max={12} className="apple-input" required value={periodForm.periodNumber} onChange={(e) => setPeriodForm({ ...periodForm, periodNumber: Number(e.target.value) })} /></div>
            <div className="apple-field"><label>Label</label><input className="apple-input" required value={periodForm.label} onChange={(e) => setPeriodForm({ ...periodForm, label: e.target.value })} /></div>
            <div className="apple-field"><label>Start</label><input type="time" className="apple-input" required value={periodForm.startTime} onChange={(e) => setPeriodForm({ ...periodForm, startTime: e.target.value })} /></div>
            <div className="apple-field"><label>End</label><input type="time" className="apple-input" required value={periodForm.endTime} onChange={(e) => setPeriodForm({ ...periodForm, endTime: e.target.value })} /></div>
            <div className="apple-field" style={{ justifyContent: 'flex-end' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: '0.35rem' }}>
                <input type="checkbox" checked={periodForm.isBreak} onChange={(e) => setPeriodForm({ ...periodForm, isBreak: e.target.checked })} /> Break
              </label>
              <button type="submit" className="apple-btn apple-btn-primary"><Clock size={14} aria-hidden="true" /> Save Period</button>
            </div>
          </form>

          <div className="apple-card">
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Period timings">
              <table className="apple-table">
                <thead><tr><th>#</th><th>Label</th><th>Time</th><th>Type</th></tr></thead>
                <tbody>
                  {(periodsQ.data || []).map((p) => (
                    <tr key={p.id}>
                      <td>{p.period_number}</td>
                      <td><strong>{p.label}</strong></td>
                      <td>{String(p.start_time).slice(0, 5)} – {String(p.end_time).slice(0, 5)}</td>
                      <td>{p.is_break ? 'Break' : 'Teaching'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'slots' && (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <form
            className="apple-card apple-form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => adminErpApi.createTimetableSlot(schoolId, slotForm), 'Timetable slot assigned (no clashes).', slotsQ.reload);
            }}
          >
            <div className="apple-field"><label>Year</label><select className="apple-select" required value={slotForm.academicYearId} onChange={(e) => setSlotForm({ ...slotForm, academicYearId: e.target.value })}><option value="">Select</option>{years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</select></div>
            <div className="apple-field"><label>Class</label><select className="apple-select" required value={slotForm.classId} onChange={(e) => setSlotForm({ ...slotForm, classId: e.target.value, sectionId: '' })}><option value="">{classes.length === 0 ? 'No active classes' : 'Select'}</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
            <div className="apple-field"><label>Section</label><select className="apple-select" required value={slotForm.sectionId} onChange={(e) => setSlotForm({ ...slotForm, sectionId: e.target.value })}>{(() => { const classSecs = sections.filter((s) => !slotForm.classId || s.class_id === Number(slotForm.classId)); if (slotForm.classId && classSecs.length === 0) return <option value="">No active sections</option>; return <><option value="">Select</option>{classSecs.map((s) => <option key={s.id} value={s.id}>{s.class_name} • {s.name}</option>)}</>; })()}</select></div>
            <div className="apple-field"><label>Subject</label><select className="apple-select" required value={slotForm.subjectId} onChange={(e) => setSlotForm({ ...slotForm, subjectId: e.target.value })}><option value="">Select</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
            <div className="apple-field"><label>Teacher</label><select className="apple-select" required value={slotForm.teacherId} onChange={(e) => setSlotForm({ ...slotForm, teacherId: e.target.value })}><option value="">Select</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.name || t.full_name}</option>)}</select></div>
            <div className="apple-field">
              <label>Day</label>
              <select className="apple-select" value={slotForm.dayOfWeek} onChange={(e) => setSlotForm({ ...slotForm, dayOfWeek: Number(e.target.value) })}>
                {[1, 2, 3, 4, 5, 6].map((d) => <option key={d} value={d}>{DAYS[d]}</option>)}
              </select>
            </div>
            <div className="apple-field"><label>Period #</label><input type="number" min={1} max={12} className="apple-input" value={slotForm.periodNumber} onChange={(e) => setSlotForm({ ...slotForm, periodNumber: Number(e.target.value) })} /></div>
            <div className="apple-field"><label>Room (Clash Check)</label><input className="apple-input" value={slotForm.roomNumber} onChange={(e) => setSlotForm({ ...slotForm, roomNumber: e.target.value })} placeholder="R-102" /></div>
            <div className="apple-field"><label>Start</label><input type="time" className="apple-input" required value={slotForm.startTime} onChange={(e) => setSlotForm({ ...slotForm, startTime: e.target.value })} /></div>
            <div className="apple-field"><label>End</label><input type="time" className="apple-input" required value={slotForm.endTime} onChange={(e) => setSlotForm({ ...slotForm, endTime: e.target.value })} /></div>
            <div className="apple-field" style={{ justifyContent: 'flex-end' }}><button type="submit" className="apple-btn apple-btn-primary">Assign Slot</button></div>
          </form>

          <div className="apple-card">
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Timetable slots">
              <table className="apple-table">
                <thead><tr><th>Day / Period</th><th>Class • Section</th><th>Subject</th><th>Teacher</th><th>Room</th><th>Action</th></tr></thead>
                <tbody>
                  {slots.map((sl) => (
                    <tr key={sl.id}>
                      <td><strong>{DAYS[sl.day_of_week]}</strong> • P{sl.period_number} ({String(sl.start_time).slice(0, 5)}–{String(sl.end_time).slice(0, 5)})</td>
                      <td>{sl.class_name} • {sl.section_name}</td>
                      <td>{sl.subject_name}</td>
                      <td>{sl.teacher_name}</td>
                      <td>{sl.room_number || '—'}</td>
                      <td><button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => run(() => adminErpApi.deleteTimetableSlot(schoolId, sl.id), 'Slot removed.', slotsQ.reload)}><Trash2 size={14} aria-hidden="true" /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'substitutes' && (
        <div className="apple-grid-2">
          <form
            className="apple-card apple-form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => adminErpApi.assignSubstitute(schoolId, subForm), 'Substitute teacher assigned.', subsQ.reload);
            }}
          >
            <div className="apple-field">
              <label>Timetable Slot</label>
              <select className="apple-select" required value={subForm.timetableId} onChange={(e) => setSubForm({ ...subForm, timetableId: e.target.value })}>
                <option value="">Select Slot</option>
                {slots.map((sl) => (
                  <option key={sl.id} value={sl.id}>
                    {DAYS[sl.day_of_week]} P{sl.period_number}: {sl.class_name} {sl.section_name} ({sl.teacher_name})
                  </option>
                ))}
              </select>
            </div>
            <div className="apple-field"><label>Date</label><input type="date" className="apple-input" required value={subForm.substituteDate} onChange={(e) => setSubForm({ ...subForm, substituteDate: e.target.value })} /></div>
            <div className="apple-field">
              <label>Substitute Teacher</label>
              <select className="apple-select" required value={subForm.substituteTeacherId} onChange={(e) => setSubForm({ ...subForm, substituteTeacherId: e.target.value })}>
                <option value="">Select Teacher</option>
                {teachers.map((t) => <option key={t.id} value={t.id}>{t.name || t.full_name}</option>)}
              </select>
            </div>
            <div className="apple-field"><label>Reason</label><input className="apple-input" value={subForm.reason} onChange={(e) => setSubForm({ ...subForm, reason: e.target.value })} placeholder="Teacher on leave" /></div>
            <div className="apple-field" style={{ justifyContent: 'flex-end' }}><button type="submit" className="apple-btn apple-btn-primary"><UserCheck size={14} aria-hidden="true" /> Assign Substitute</button></div>
          </form>

          <div className="apple-card">
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Substitute teachers list">
              <table className="apple-table">
                <thead><tr><th>Date</th><th>Class</th><th>Original → Substitute</th><th>Action</th></tr></thead>
                <tbody>
                  {(subsQ.data || []).map((sb) => (
                    <tr key={sb.id}>
                      <td>{String(sb.substitute_date).slice(0, 10)} (P{sb.period_number})</td>
                      <td>{sb.class_name} • {sb.section_name} ({sb.subject_name})</td>
                      <td>{sb.original_teacher_name} → <strong>{sb.substitute_teacher_name}</strong></td>
                      <td><button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => run(() => adminErpApi.deleteSubstitute(schoolId, sb.id), 'Substitute removed.', subsQ.reload)}><Trash2 size={14} aria-hidden="true" /></button></td>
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
