import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../api/client.js';

export default function AcademicsFeesPanel({ schoolId, activeRole, section }) {
  const [classes, setClasses] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [events, setEvents] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [feeStructures, setFeeStructures] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [newClass, setNewClass] = useState({ name: '', displayOrder: 1, allowStudentLogin: false });
  const [newSubject, setNewSubject] = useState({ name: '', code: '' });

  const isAdmin = activeRole === 'admin';
  const canManageFees = activeRole === 'admin' || activeRole === 'teacher';

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [clsRes, subRes, evRes, rtRes] = await Promise.all([
        apiRequest(`/schools/${schoolId}/classes`),
        apiRequest(`/schools/${schoolId}/subjects`),
        apiRequest(`/schools/${schoolId}/academics/events`),
        apiRequest(`/schools/${schoolId}/transport/routes`),
      ]);
      setClasses(clsRes?.data || []);
      setSubjects(subRes?.data || []);
      setEvents(evRes?.data || []);
      setRoutes(rtRes?.data || []);

      if (canManageFees) {
        const feeRes = await apiRequest(`/schools/${schoolId}/fees/structures`);
        setFeeStructures(feeRes?.data || []);
      } else {
        setFeeStructures([]);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [schoolId, canManageFees]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function createClass(e) {
    e.preventDefault();
    setMsg('');
    setError('');
    try {
      await apiRequest(`/schools/${schoolId}/classes`, {
        method: 'POST',
        body: JSON.stringify({
          name: newClass.name,
          displayOrder: Number(newClass.displayOrder),
          allowStudentLogin: newClass.allowStudentLogin,
        }),
      });
      setNewClass({ name: '', displayOrder: 1, allowStudentLogin: false });
      setMsg('Class created.');
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function createSubject(e) {
    e.preventDefault();
    setMsg('');
    setError('');
    try {
      await apiRequest(`/schools/${schoolId}/subjects`, {
        method: 'POST',
        body: JSON.stringify(newSubject),
      });
      setNewSubject({ name: '', code: '' });
      setMsg('Subject created.');
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  if (loading) return <p>Loading school configuration...</p>;

  return (
    <section>
      <h2 style={{ marginTop: 0 }}>
        {section === 'fees' ? 'Fees & Transport' : 'Academics, Classes & Events'}
      </h2>

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: '1rem' }}>
          {error}
        </div>
      )}
      {msg && (
        <div className="alert alert-success" role="status" style={{ marginBottom: '1rem' }}>
          {msg}
        </div>
      )}

      {section === 'academics' && (
        <div className="form-stack">
          {isAdmin && (
            <div className="grid-auto">
              <form className="card form-stack" onSubmit={createClass}>
                <h3 style={{ margin: 0 }}>Add Class</h3>
                <div className="field">
                  <label htmlFor="cls-name">Class Name</label>
                  <input
                    id="cls-name"
                    required
                    value={newClass.name}
                    onChange={(e) => setNewClass({ ...newClass, name: e.target.value })}
                    placeholder="e.g. Class 9"
                  />
                </div>
                <div className="field">
                  <label htmlFor="cls-order">Order</label>
                  <input
                    id="cls-order"
                    type="number"
                    min={0}
                    value={newClass.displayOrder}
                    onChange={(e) => setNewClass({ ...newClass, displayOrder: e.target.value })}
                  />
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="checkbox"
                    checked={newClass.allowStudentLogin}
                    onChange={(e) =>
                      setNewClass({ ...newClass, allowStudentLogin: e.target.checked })
                    }
                  />
                  <span>Allow Independent Student Login (Class 5+)</span>
                </label>
                <button type="submit" className="btn btn-primary btn-sm">
                  Add Class
                </button>
              </form>

              <form className="card form-stack" onSubmit={createSubject}>
                <h3 style={{ margin: 0 }}>Add Subject</h3>
                <div className="field">
                  <label htmlFor="sub-name">Subject Name</label>
                  <input
                    id="sub-name"
                    required
                    value={newSubject.name}
                    onChange={(e) => setNewSubject({ ...newSubject, name: e.target.value })}
                    placeholder="e.g. Physics"
                  />
                </div>
                <div className="field">
                  <label htmlFor="sub-code">Code</label>
                  <input
                    id="sub-code"
                    value={newSubject.code}
                    onChange={(e) =>
                      setNewSubject({ ...newSubject, code: e.target.value.toUpperCase() })
                    }
                    placeholder="PHY"
                  />
                </div>
                <button type="submit" className="btn btn-primary btn-sm">
                  Add Subject
                </button>
              </form>
            </div>
          )}

          <div className="grid-auto">
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Classes ({classes.length})</h3>
              <ul style={{ margin: 0, paddingLeft: '1.2rem' }}>
                {classes.map((c) => (
                  <li key={c.id}>
                    <strong>{c.name}</strong> — Student Login:{' '}
                    {c.allow_student_login ? 'Enabled (5–12)' : 'Parent-Only'}
                  </li>
                ))}
              </ul>
            </div>
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Subjects ({subjects.length})</h3>
              <ul style={{ margin: 0, paddingLeft: '1.2rem' }}>
                {subjects.map((s) => (
                  <li key={s.id}>
                    {s.name} {s.code ? `(${s.code})` : ''}
                  </li>
                ))}
              </ul>
            </div>
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Calendar Events ({events.length})</h3>
              <ul style={{ margin: 0, paddingLeft: '1.2rem' }}>
                {events.map((ev) => (
                  <li key={ev.id}>
                    <strong>{ev.title}</strong> ({ev.start_date})
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {section === 'fees' && (
        <div className="grid-auto">
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Fee Structures ({feeStructures.length})</h3>
            {feeStructures.length === 0 ? (
              <p style={{ color: 'var(--text-muted)' }}>No fee structures configured yet.</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: '1.2rem' }}>
                {feeStructures.map((f) => (
                  <li key={f.id}>
                    <strong>{f.name}</strong> — ₹{((f.amount_paise || 0) / 100).toFixed(2)} (
                    {f.frequency})
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>Bus Routes ({routes.length})</h3>
            {routes.length === 0 ? (
              <p style={{ color: 'var(--text-muted)' }}>No bus routes configured yet.</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: '1.2rem' }}>
                {routes.map((r) => (
                  <li key={r.id}>
                    <strong>{r.route_name}</strong> ({r.route_code}) — Vehicle:{' '}
                    {r.vehicle_number}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
