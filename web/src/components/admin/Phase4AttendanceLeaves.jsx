import { useEffect, useState } from 'react';
import { AlertTriangle, Check, X } from 'lucide-react';
import { adminErpApi } from '../../api/adminErpApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useAdminQuery } from '../../hooks/useAdminQuery.js';
import { SectionHeader, SkeletonRows, StatCard, StatusPill } from './AdminUiPrimitives.jsx';

export default function Phase4AttendanceLeaves({ schoolId }) {
  const { pushToast } = useToast();
  const [subTab, setSubTab] = useState('students');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [classId, setClassId] = useState('');
  const [stuStatuses, setStuStatuses] = useState({});
  const [empStatuses, setEmpStatuses] = useState({});

  const classesQ = useAdminQuery(() => adminErpApi.listClasses(schoolId, { limit: 100, activeOnly: 'true' }), [schoolId]);
  const classes = classesQ.data?.items || [];
  const activeClassId = classId || classes[0]?.id || '';

  const stuRollQ = useAdminQuery(
    () => (activeClassId ? adminErpApi.getStudentRoll(schoolId, { classId: activeClassId, date }) : Promise.resolve({ data: [] })),
    [schoolId, activeClassId, date]
  );
  const empRollQ = useAdminQuery(() => adminErpApi.getEmployeeRoll(schoolId, { date }), [schoolId, date]);
  const summaryQ = useAdminQuery(() => adminErpApi.getAttendanceSummary(schoolId, { month }), [schoolId, month]);
  const leavesQ = useAdminQuery(() => adminErpApi.listLeaves(schoolId, { limit: 50 }), [schoolId]);

  useEffect(() => {
    const map = {};
    (stuRollQ.data || []).forEach((r) => {
      map[r.student_id] = r.status === 'unmarked' ? 'present' : r.status;
    });
    setStuStatuses(map);
  }, [stuRollQ.data]);

  useEffect(() => {
    const map = {};
    (empRollQ.data || []).forEach((r) => {
      const key = `${r.employee_type}:${r.employee_id}`;
      map[key] = r.status === 'unmarked' ? 'present' : r.status;
    });
    setEmpStatuses(map);
  }, [empRollQ.data]);

  async function saveStudentRoll() {
    const rows = stuRollQ.data || [];
    if (!rows.length) return;
    try {
      const distinctSections = new Set(rows.map((r) => r.section_id).filter(Boolean));
      await adminErpApi.saveStudentRoll(schoolId, {
        classId: Number(activeClassId),
        sectionId: distinctSections.size === 1 ? [...distinctSections][0] : null,
        attendanceDate: date,
        entries: rows.map((r) => ({ studentId: r.student_id, status: stuStatuses[r.student_id] || 'present' })),
      });
      pushToast('Student attendance saved.');
      await Promise.all([stuRollQ.reload(), summaryQ.reload()]);
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    }
  }

  async function saveEmployeeRoll() {
    const rows = empRollQ.data || [];
    if (!rows.length) return;
    try {
      await adminErpApi.saveEmployeeRoll(schoolId, {
        attendanceDate: date,
        entries: rows.map((r) => {
          const key = `${r.employee_type}:${r.employee_id}`;
          return {
            employeeType: r.employee_type,
            employeeId: r.employee_id,
            userId: r.user_id || undefined,
            status: empStatuses[key] || 'present',
          };
        }),
      });
      pushToast('Employee attendance saved.');
      await Promise.all([empRollQ.reload(), summaryQ.reload()]);
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    }
  }

  async function decideLeave(leaveId, status) {
    try {
      await adminErpApi.reviewLeave(schoolId, leaveId, { status });
      pushToast(`Leave ${status}.`);
      await leavesQ.reload();
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    }
  }

  const summary = summaryQ.data;

  return (
    <div>
      <SectionHeader
        title="Attendance & Leave Approvals"
        subtitle="View & correct student and employee attendance, approve/reject leaves, monitor monthly summaries & low-attendance alerts."
      />

      <div className="apple-tabs" role="tablist">
        {[
          ['students', 'Student Attendance'],
          ['employees', 'Teacher & Staff Attendance'],
          ['leaves', 'Leave Approvals'],
          ['alerts', 'Monthly Summary & Alerts'],
        ].map(([id, label]) => (
          <button key={id} type="button" role="tab" className="apple-tab-btn" aria-selected={subTab === id} onClick={() => setSubTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {subTab === 'students' && (
        <div className="apple-card">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', justifyContent: 'space-between', marginBottom: '0.9rem' }}>
            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
              <select aria-label="Filter class" className="apple-select" style={{ width: 180 }} value={activeClassId} onChange={(e) => setClassId(e.target.value)}>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <input aria-label="Attendance date" type="date" className="apple-input" style={{ width: 170 }} value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <button type="button" className="apple-btn apple-btn-primary" onClick={saveStudentRoll}>Save Student Roll</button>
          </div>
          {stuRollQ.loading ? <SkeletonRows /> : (
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Student attendance roll">
              <table className="apple-table">
                <thead><tr><th>Scholar No</th><th>Student</th><th>Section</th><th>Current</th><th>Mark Status</th></tr></thead>
                <tbody>
                  {(stuRollQ.data || []).map((r) => (
                    <tr key={r.student_id}>
                      <td><code>{r.scholar_number}</code></td>
                      <td><strong>{r.full_name}</strong></td>
                      <td>{r.section_name}</td>
                      <td><StatusPill status={r.status} /></td>
                      <td>
                        <select className="apple-select" style={{ maxWidth: 145 }} value={stuStatuses[r.student_id] || 'present'} onChange={(e) => setStuStatuses({ ...stuStatuses, [r.student_id]: e.target.value })}>
                          <option value="present">Present</option>
                          <option value="absent">Absent</option>
                          <option value="late">Late</option>
                          <option value="half_day">Half Day</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {subTab === 'employees' && (
        <div className="apple-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.9rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <input aria-label="Employee attendance date" type="date" className="apple-input" style={{ width: 170 }} value={date} onChange={(e) => setDate(e.target.value)} />
            <button type="button" className="apple-btn apple-btn-primary" onClick={saveEmployeeRoll}>Save Employee Attendance</button>
          </div>
          <div className="table-wrapper" tabIndex={0} role="region" aria-label="Employee attendance">
            <table className="apple-table">
              <thead><tr><th>Code</th><th>Name</th><th>Role</th><th>Status</th><th>Mark</th></tr></thead>
              <tbody>
                {(empRollQ.data || []).map((r) => {
                  const key = `${r.employee_type}:${r.employee_id}`;
                  return (
                    <tr key={key}>
                      <td><code>{r.employee_code}</code></td>
                      <td><strong>{r.full_name}</strong></td>
                      <td><StatusPill status={r.role_label} /></td>
                      <td><StatusPill status={r.status} /></td>
                      <td>
                        <select className="apple-select" style={{ maxWidth: 145 }} value={empStatuses[key] || 'present'} onChange={(e) => setEmpStatuses({ ...empStatuses, [key]: e.target.value })}>
                          <option value="present">Present</option>
                          <option value="absent">Absent</option>
                          <option value="late">Late</option>
                          <option value="half_day">Half Day</option>
                          <option value="on_leave">On Leave</option>
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'leaves' && (
        <div className="apple-card">
          <div className="table-wrapper" tabIndex={0} role="region" aria-label="Leave requests">
            <table className="apple-table">
              <thead><tr><th>Applicant</th><th>Category</th><th>Dates</th><th>Reason</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                {(leavesQ.data?.items || []).map((l) => (
                  <tr key={l.id}>
                    <td><strong>{l.applicant_name || `User #${l.applied_by_user_id}`}</strong></td>
                    <td>{l.applicant_category} ({l.leave_type})</td>
                    <td>{String(l.start_date).slice(0, 10)} → {String(l.end_date).slice(0, 10)}</td>
                    <td>{l.reason}</td>
                    <td><StatusPill status={l.status} /></td>
                    <td style={{ display: 'flex', gap: '0.35rem' }}>
                      {l.status === 'pending' && (
                        <>
                          <button type="button" className="apple-btn apple-btn-primary apple-btn-sm" onClick={() => decideLeave(l.id, 'approved')}><Check size={13} aria-hidden="true" /> Approve</button>
                          <button type="button" className="apple-btn apple-btn-danger apple-btn-sm" onClick={() => decideLeave(l.id, 'rejected')}><X size={13} aria-hidden="true" /> Reject</button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'alerts' && (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <label htmlFor="att-month" style={{ fontWeight: 600, fontSize: '0.88rem' }}>Month:</label>
            <input id="att-month" type="month" className="apple-input" style={{ width: 180 }} value={month} onChange={(e) => setMonth(e.target.value)} />
          </div>
          <div className="apple-grid-stats">
            <StatCard label="Student Present Entries" value={summary?.studentMonthly?.present ?? 0} hint={`Month ${month}`} />
            <StatCard label="Student Absent Entries" value={summary?.studentMonthly?.absent ?? 0} hint="Needs follow-up" />
            <StatCard label="Staff Present Entries" value={summary?.employeeMonthly?.present ?? 0} hint={`Month ${month}`} />
            <StatCard label="Low-Attendance Alerts" value={summary?.lowAttendanceAlerts?.length ?? 0} hint={`Threshold < ${summary?.threshold ?? 75}%`} />
          </div>
          <div className="apple-card">
            <h2 style={{ margin: '0 0 0.75rem', fontSize: '1.05rem', fontFamily: 'var(--apple-font)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <AlertTriangle size={16} aria-hidden="true" /> Low-Attendance Students (&lt; {summary?.threshold ?? 75}%)
            </h2>
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Low attendance alerts">
              <table className="apple-table">
                <thead><tr><th>Scholar No</th><th>Student</th><th>Class</th><th>Present / Total</th><th>%</th></tr></thead>
                <tbody>
                  {(summary?.lowAttendanceAlerts || []).map((a) => (
                    <tr key={a.student_id}>
                      <td><code>{a.scholar_number}</code></td>
                      <td><strong>{a.full_name}</strong></td>
                      <td>{a.class_name || '—'}</td>
                      <td>{a.present_days} / {a.total_days}</td>
                      <td><StatusPill status={`${a.attendance_pct}%`} /></td>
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
