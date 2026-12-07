import { useState } from 'react';
import { Bus, MapPin } from 'lucide-react';
import { adminErpApi } from '../../api/adminErpApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useAdminQuery } from '../../hooks/useAdminQuery.js';
import { SectionHeader, StatusPill } from './AdminUiPrimitives.jsx';

export default function Phase9Transport({ schoolId }) {
  const { pushToast } = useToast();
  const [subTab, setSubTab] = useState('routes');
  const [selectedRouteId, setSelectedRouteId] = useState('');

  const routesQ = useAdminQuery(() => adminErpApi.listTransportRoutes(schoolId, { limit: 50 }), [schoolId]);
  const staffQ = useAdminQuery(() => adminErpApi.listStaff(schoolId, { limit: 100 }), [schoolId]);
  const studentsQ = useAdminQuery(() => adminErpApi.listStudents(schoolId, { limit: 100 }), [schoolId]);
  const yearsQ = useAdminQuery(() => adminErpApi.listAcademicYears(schoolId, { limit: 20 }), [schoolId]);
  const assignmentsQ = useAdminQuery(() => adminErpApi.listTransportAssignments(schoolId, { limit: 50 }), [schoolId]);

  const routes = routesQ.data?.items || [];
  const activeRouteId = selectedRouteId || routes[0]?.id || '';
  const stopsQ = useAdminQuery(
    () => (activeRouteId ? adminErpApi.listStops(schoolId, activeRouteId) : Promise.resolve({ data: [] })),
    [schoolId, activeRouteId]
  );

  const staff = staffQ.data?.items || staffQ.data || [];
  const drivers = staff.filter((s) => s.staff_type === 'driver');
  const guards = staff.filter((s) => s.staff_type === 'guard');
  const students = studentsQ.data?.items || studentsQ.data || [];
  const years = yearsQ.data?.items || [];
  const stops = stopsQ.data || [];

  const [routeForm, setRouteForm] = useState({ routeName: '', routeCode: '', vehicleNumber: '', driverStaffId: '', guardStaffId: '', capacity: 40, routeFeeInr: 1200 });
  const [stopForm, setStopForm] = useState({ stopName: '', stopOrder: 1, pickupTime: '07:30', dropTime: '14:30', monthlyFeeInr: 1200 });
  const [assignForm, setAssignForm] = useState({ studentId: '', academicYearId: '', routeId: '', stopId: '', createTransportFeeInvoice: true });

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
        title="Transport, Fleet & Fee Link"
        subtitle="Manage bus routes, vehicles, driver & guard assignment, route stops, student mapping, and automatic transport fee linking."
      />

      <div className="apple-tabs" role="tablist">
        {[
          ['routes', 'Routes & Buses'],
          ['stops', 'Route Stops'],
          ['mapping', 'Student Mapping & Fee Link'],
        ].map(([id, label]) => (
          <button key={id} type="button" role="tab" className="apple-tab-btn" aria-selected={subTab === id} onClick={() => setSubTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {subTab === 'routes' && (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <form
            className="apple-card apple-form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              run(
                () =>
                  adminErpApi.createTransportRoute(schoolId, {
                    ...routeForm,
                    driverStaffId: routeForm.driverStaffId ? Number(routeForm.driverStaffId) : null,
                    guardStaffId: routeForm.guardStaffId ? Number(routeForm.guardStaffId) : null,
                    routeFeePaise: Math.round(Number(routeForm.routeFeeInr || 0) * 100),
                  }),
                'Bus route created.',
                routesQ.reload
              );
            }}
          >
            <div className="apple-field"><label>Route Name</label><input className="apple-input" required value={routeForm.routeName} onChange={(e) => setRouteForm({ ...routeForm, routeName: e.target.value })} placeholder="North City Express" /></div>
            <div className="apple-field"><label>Code</label><input className="apple-input" required value={routeForm.routeCode} onChange={(e) => setRouteForm({ ...routeForm, routeCode: e.target.value.toUpperCase() })} placeholder="RT-01" /></div>
            <div className="apple-field"><label>Bus / Vehicle No</label><input className="apple-input" required value={routeForm.vehicleNumber} onChange={(e) => setRouteForm({ ...routeForm, vehicleNumber: e.target.value.toUpperCase() })} placeholder="BR-11-AB-1020" /></div>
            <div className="apple-field"><label>Driver</label><select className="apple-select" value={routeForm.driverStaffId} onChange={(e) => setRouteForm({ ...routeForm, driverStaffId: e.target.value })}><option value="">Unassigned</option>{drivers.map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}</select></div>
            <div className="apple-field"><label>Guard</label><select className="apple-select" value={routeForm.guardStaffId} onChange={(e) => setRouteForm({ ...routeForm, guardStaffId: e.target.value })}><option value="">Unassigned</option>{guards.map((g) => <option key={g.id} value={g.id}>{g.full_name}</option>)}</select></div>
            <div className="apple-field"><label>Monthly Fee (INR)</label><input type="number" className="apple-input" value={routeForm.routeFeeInr} onChange={(e) => setRouteForm({ ...routeForm, routeFeeInr: e.target.value })} /></div>
            <div className="apple-field" style={{ justifyContent: 'flex-end' }}><button type="submit" className="apple-btn apple-btn-primary"><Bus size={14} aria-hidden="true" /> Create Route</button></div>
          </form>

          <div className="apple-card">
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Transport routes">
              <table className="apple-table">
                <thead><tr><th>Route</th><th>Vehicle</th><th>Driver / Guard</th><th>Stops / Students</th><th>Status</th></tr></thead>
                <tbody>
                  {routes.map((r) => (
                    <tr key={r.id}>
                      <td><strong>{r.route_name}</strong> (<code>{r.route_code}</code>)</td>
                      <td>{r.vehicle_number}</td>
                      <td>Driver: {r.driver_name || '—'} • Guard: {r.guard_name || '—'}</td>
                      <td>{r.stops_count} stops • {r.assigned_students} students</td>
                      <td><StatusPill status={r.is_active ? 'active' : 'inactive'} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'stops' && (
        <div className="apple-grid-2">
          <form
            className="apple-card apple-form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              run(
                () =>
                  adminErpApi.createStop(schoolId, activeRouteId, {
                    ...stopForm,
                    monthlyFeePaise: Math.round(Number(stopForm.monthlyFeeInr || 0) * 100),
                  }),
                'Bus stop added.',
                stopsQ.reload
              );
            }}
          >
            <div className="apple-field"><label>Route</label><select className="apple-select" value={activeRouteId} onChange={(e) => setSelectedRouteId(e.target.value)}>{routes.map((r) => <option key={r.id} value={r.id}>{r.route_name}</option>)}</select></div>
            <div className="apple-field"><label>Stop Name</label><input className="apple-input" required value={stopForm.stopName} onChange={(e) => setStopForm({ ...stopForm, stopName: e.target.value })} /></div>
            <div className="apple-field"><label>Order #</label><input type="number" min={1} className="apple-input" value={stopForm.stopOrder} onChange={(e) => setStopForm({ ...stopForm, stopOrder: Number(e.target.value) })} /></div>
            <div className="apple-field"><label>Pickup</label><input type="time" className="apple-input" required value={stopForm.pickupTime} onChange={(e) => setStopForm({ ...stopForm, pickupTime: e.target.value })} /></div>
            <div className="apple-field"><label>Drop</label><input type="time" className="apple-input" required value={stopForm.dropTime} onChange={(e) => setStopForm({ ...stopForm, dropTime: e.target.value })} /></div>
            <div className="apple-field"><label>Monthly Fee (INR)</label><input type="number" className="apple-input" value={stopForm.monthlyFeeInr} onChange={(e) => setStopForm({ ...stopForm, monthlyFeeInr: e.target.value })} /></div>
            <div className="apple-field" style={{ justifyContent: 'flex-end' }}><button type="submit" className="apple-btn apple-btn-primary" disabled={!activeRouteId}><MapPin size={14} aria-hidden="true" /> Add Stop</button></div>
          </form>

          <div className="apple-card">
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Bus stops">
              <table className="apple-table">
                <thead><tr><th>#</th><th>Stop</th><th>Timings</th><th>Monthly Fee</th><th>Action</th></tr></thead>
                <tbody>
                  {stops.map((st) => (
                    <tr key={st.id}>
                      <td>{st.stop_order}</td>
                      <td><strong>{st.stop_name}</strong></td>
                      <td>{String(st.pickup_time).slice(0, 5)} / {String(st.drop_time).slice(0, 5)}</td>
                      <td>₹{(Number(st.monthly_fee_paise) / 100).toLocaleString('en-IN')}</td>
                      <td><button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => run(() => adminErpApi.deleteStop(schoolId, st.id), 'Stop removed.', stopsQ.reload)}>Remove</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'mapping' && (
        <div className="apple-grid-2">
          <form
            className="apple-card apple-form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => adminErpApi.assignTransport(schoolId, { ...assignForm, routeId: Number(assignForm.routeId || activeRouteId) }), 'Student mapped to route!', assignmentsQ.reload);
            }}
          >
            <div className="apple-field"><label>Academic Year</label><select className="apple-select" required value={assignForm.academicYearId} onChange={(e) => setAssignForm({ ...assignForm, academicYearId: e.target.value })}><option value="">Select</option>{years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</select></div>
            <div className="apple-field"><label>Student</label><select className="apple-select" required value={assignForm.studentId} onChange={(e) => setAssignForm({ ...assignForm, studentId: e.target.value })}><option value="">Select</option>{students.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.scholar_number})</option>)}</select></div>
            <div className="apple-field"><label>Route</label><select className="apple-select" required value={assignForm.routeId || activeRouteId} onChange={(e) => { setAssignForm({ ...assignForm, routeId: e.target.value }); setSelectedRouteId(e.target.value); }}><option value="">Select</option>{routes.map((r) => <option key={r.id} value={r.id}>{r.route_name}</option>)}</select></div>
            <div className="apple-field"><label>Stop</label><select className="apple-select" required value={assignForm.stopId} onChange={(e) => setAssignForm({ ...assignForm, stopId: e.target.value })}><option value="">Select</option>{stops.map((st) => <option key={st.id} value={st.id}>{st.stop_name}</option>)}</select></div>
            <div className="apple-field" style={{ justifyContent: 'flex-end' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: '0.35rem' }}>
                <input type="checkbox" checked={assignForm.createTransportFeeInvoice} onChange={(e) => setAssignForm({ ...assignForm, createTransportFeeInvoice: e.target.checked })} />
                Generate Monthly Transport Fee Invoice
              </label>
              <button type="submit" className="apple-btn apple-btn-primary">Assign Student</button>
            </div>
          </form>

          <div className="apple-card">
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Student bus assignments">
              <table className="apple-table">
                <thead><tr><th>Student</th><th>Route</th><th>Stop</th><th>Monthly Fee</th></tr></thead>
                <tbody>
                  {(assignmentsQ.data?.items || []).map((a) => (
                    <tr key={a.id}>
                      <td><strong>{a.student_name}</strong> ({a.scholar_number})</td>
                      <td>{a.route_name} ({a.vehicle_number})</td>
                      <td>{a.stop_name}</td>
                      <td>₹{(Number(a.monthly_fee_paise) / 100).toLocaleString('en-IN')}</td>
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
