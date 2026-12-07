import { useState } from 'react';
import { Bell, Calendar, Send } from 'lucide-react';
import { adminErpApi } from '../../api/adminErpApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useAdminQuery } from '../../hooks/useAdminQuery.js';
import { PaginationBar, SectionHeader, StatusPill } from './AdminUiPrimitives.jsx';

export default function Phase8Communication({ schoolId }) {
  const { pushToast } = useToast();
  const [subTab, setSubTab] = useState('notices');
  const [page, setPage] = useState(1);

  const noticesQ = useAdminQuery(() => adminErpApi.listNotices(schoolId, { page }), [schoolId, page]);
  const templatesQ = useAdminQuery(() => adminErpApi.listTemplates(schoolId), [schoolId]);
  const eventsQ = useAdminQuery(() => adminErpApi.listEvents(schoolId), [schoolId]);

  const [noticeForm, setNoticeForm] = useState({ title: '', body: '', category: 'notice', targetScope: 'all', targetRoles: [], channels: ['in_app'] });
  const [tplForm, setTplForm] = useState({ code: '', name: '', channel: 'email', subject: '', body: '' });
  const [eventForm, setEventForm] = useState({ title: '', eventType: 'event', startDate: '', endDate: '', description: '' });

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
        title="Communication, Circulars & Templates"
        subtitle="Publish targeted notices/circulars (by school, role, class, or user), manage notification templates, track reads & school events."
      />

      <div className="apple-tabs" role="tablist">
        {[
          ['notices', 'Notices & Circulars'],
          ['templates', 'Notification Templates'],
          ['events', 'School Events'],
        ].map(([id, label]) => (
          <button key={id} type="button" role="tab" className="apple-tab-btn" aria-selected={subTab === id} onClick={() => setSubTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {subTab === 'notices' && (
        <div className="apple-grid-2">
          <form
            className="apple-card"
            style={{ display: 'grid', gap: '0.75rem', alignContent: 'start' }}
            onSubmit={(e) => {
              e.preventDefault();
              run(() => adminErpApi.createNotice(schoolId, noticeForm), 'Notice published!', () => {
                setNoticeForm({ title: '', body: '', category: 'notice', targetScope: 'all', targetRoles: [], channels: ['in_app'] });
                return noticesQ.reload();
              });
            }}
          >
            <div className="apple-field"><label>Title</label><input className="apple-input" required value={noticeForm.title} onChange={(e) => setNoticeForm({ ...noticeForm, title: e.target.value })} placeholder="Parent-Teacher Meeting Saturday" /></div>
            <div className="apple-form-grid">
              <div className="apple-field"><label>Category</label><select className="apple-select" value={noticeForm.category} onChange={(e) => setNoticeForm({ ...noticeForm, category: e.target.value })}><option value="notice">Notice</option><option value="circular">Circular</option><option value="urgent">Urgent</option><option value="event">Event</option></select></div>
              <div className="apple-field"><label>Audience</label><select className="apple-select" value={noticeForm.targetScope} onChange={(e) => setNoticeForm({ ...noticeForm, targetScope: e.target.value })}><option value="all">All Users</option><option value="roles">Specific Roles</option><option value="classes">Specific Classes</option><option value="individual">Individual</option></select></div>
            </div>
            {noticeForm.targetScope === 'roles' && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                {['teacher', 'parent', 'student', 'guard', 'driver'].map((r) => {
                  const active = noticeForm.targetRoles.includes(r);
                  return (
                    <button key={r} type="button" className={`apple-btn apple-btn-sm ${active ? 'apple-btn-primary' : 'apple-btn-ghost'}`} onClick={() => setNoticeForm({ ...noticeForm, targetRoles: active ? noticeForm.targetRoles.filter((x) => x !== r) : [...noticeForm.targetRoles, r] })}>
                      {r}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="apple-field"><label>Message Body</label><textarea className="apple-textarea" required value={noticeForm.body} onChange={(e) => setNoticeForm({ ...noticeForm, body: e.target.value })} /></div>
            <button type="submit" className="apple-btn apple-btn-primary"><Send size={14} aria-hidden="true" /> Publish Notice</button>
          </form>

          <div className="apple-card">
            <div style={{ display: 'grid', gap: '0.6rem' }}>
              {(noticesQ.data?.items || []).map((n) => (
                <div key={n.id} style={{ padding: '0.75rem', borderRadius: 12, background: 'var(--apple-surface-muted)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                    <strong>{n.title}</strong>
                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                      <StatusPill status={n.category} />
                      <span className="apple-pill"><Bell size={12} aria-hidden="true" /> {n.read_count} reads</span>
                    </div>
                  </div>
                  <p style={{ margin: '0.35rem 0', fontSize: '0.86rem', color: 'var(--apple-text-secondary)' }}>{n.body}</p>
                  <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => run(() => adminErpApi.deleteNotice(schoolId, n.id), 'Notice deleted.', noticesQ.reload)}>Delete</button>
                </div>
              ))}
            </div>
            <PaginationBar meta={noticesQ.data?.meta} onPageChange={setPage} />
          </div>
        </div>
      )}

      {subTab === 'templates' && (
        <div className="apple-grid-2">
          <form className="apple-card" style={{ display: 'grid', gap: '0.75rem' }} onSubmit={(e) => { e.preventDefault(); run(() => adminErpApi.upsertTemplate(schoolId, tplForm), 'Template saved.', templatesQ.reload); }}>
            <div className="apple-field"><label>Code</label><input className="apple-input" required value={tplForm.code} onChange={(e) => setTplForm({ ...tplForm, code: e.target.value.toUpperCase() })} placeholder="FEE_REMINDER" /></div>
            <div className="apple-field"><label>Name</label><input className="apple-input" required value={tplForm.name} onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })} /></div>
            <div className="apple-field"><label>Channel</label><select className="apple-select" value={tplForm.channel} onChange={(e) => setTplForm({ ...tplForm, channel: e.target.value })}><option value="in_app">In-App</option><option value="email">Email</option><option value="sms">SMS</option><option value="push">Push</option></select></div>
            <div className="apple-field"><label>Template Body</label><textarea className="apple-textarea" required value={tplForm.body} onChange={(e) => setTplForm({ ...tplForm, body: e.target.value })} /></div>
            <button type="submit" className="apple-btn apple-btn-primary">Save Template</button>
          </form>
          <div className="apple-card">
            {(templatesQ.data || []).map((t) => (
              <div key={t.id} style={{ padding: '0.7rem', borderRadius: 10, background: 'var(--apple-surface-muted)', marginBottom: '0.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <strong>{t.name} (<code>{t.code}</code>)</strong>
                  <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => run(() => adminErpApi.deleteTemplate(schoolId, t.id), 'Template deleted.', templatesQ.reload)}>Delete</button>
                </div>
                <div style={{ fontSize: '0.84rem', color: 'var(--apple-text-secondary)', marginTop: 4 }}>{t.body}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'events' && (
        <div className="apple-grid-2">
          <form className="apple-card apple-form-grid" onSubmit={(e) => { e.preventDefault(); run(() => adminErpApi.createEvent(schoolId, eventForm), 'Event added.', eventsQ.reload); }}>
            <div className="apple-field"><label>Event Title</label><input className="apple-input" required value={eventForm.title} onChange={(e) => setEventForm({ ...eventForm, title: e.target.value })} /></div>
            <div className="apple-field"><label>Type</label><select className="apple-select" value={eventForm.eventType} onChange={(e) => setEventForm({ ...eventForm, eventType: e.target.value })}><option value="event">Event</option><option value="ptm">PTM</option><option value="exam">Exam</option><option value="holiday">Holiday</option></select></div>
            <div className="apple-field"><label>Start</label><input type="date" className="apple-input" required value={eventForm.startDate} onChange={(e) => setEventForm({ ...eventForm, startDate: e.target.value })} /></div>
            <div className="apple-field"><label>End</label><input type="date" className="apple-input" required value={eventForm.endDate} onChange={(e) => setEventForm({ ...eventForm, endDate: e.target.value })} /></div>
            <div className="apple-field" style={{ justifyContent: 'flex-end' }}><button type="submit" className="apple-btn apple-btn-primary"><Calendar size={14} aria-hidden="true" /> Create Event</button></div>
          </form>
          <div className="apple-card">
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="School events">
              <table className="apple-table">
                <thead><tr><th>Event</th><th>Type</th><th>Dates</th><th>Action</th></tr></thead>
                <tbody>
                  {(eventsQ.data || []).map((ev) => (
                    <tr key={ev.id}>
                      <td><strong>{ev.title}</strong></td>
                      <td><StatusPill status={ev.event_type} /></td>
                      <td>{String(ev.start_date).slice(0, 10)} → {String(ev.end_date).slice(0, 10)}</td>
                      <td><button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => run(() => adminErpApi.deleteEvent(schoolId, ev.id), 'Event removed.', eventsQ.reload)}>Delete</button></td>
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
