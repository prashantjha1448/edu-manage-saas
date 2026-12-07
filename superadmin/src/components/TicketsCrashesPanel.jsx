import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Activity, MessageSquare, Plus, RefreshCw, Send, Ticket } from 'lucide-react';
import { selectPlatformAuth } from '../store/authSlice.js';
import ConfirmDialog from './ConfirmDialog.jsx';
import PaginationControls from './PaginationControls.jsx';
import {
  formatApiError,
  useAddTicketMessageMutation,
  useCreateTicketMutation,
  useGetPlatformErrorsQuery,
  useGetTicketMessagesQuery,
  useGetTicketsQuery,
  useUpdateTicketMutation,
} from '../store/platformApi.js';
import { compactObject, formatDateTime, statusTone } from '../utils/formatters.js';

export default function TicketsCrashesPanel({ schools, view = 'all' }) {
  const showTickets = view === 'all' || view === 'tickets';
  const showCrashes = view === 'all' || view === 'crashes';
  const { selectedSchoolId } = useSelector(selectPlatformAuth);
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [ticketSchoolFilter, setTicketSchoolFilter] = useState(selectedSchoolId || '');
  const [ticketPage, setTicketPage] = useState(1);
  const [ticketConfirm, setTicketConfirm] = useState(null);
  const [activeThreadTicket, setActiveThreadTicket] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [replyInternal, setReplyInternal] = useState(false);
  const [showNewTicket, setShowNewTicket] = useState(false);
  const [banner, setBanner] = useState(null);

  const [newTicket, setNewTicket] = useState({
    schoolId: schools[0] ? String(schools[0].id) : '',
    raisedByName: '',
    raisedByContact: '',
    category: 'bug',
    priority: 'medium',
    subject: '',
    description: '',
  });

  const [errorSchoolFilter, setErrorSchoolFilter] = useState(selectedSchoolId || '');
  const [crashesOnly, setCrashesOnly] = useState(true);

  useEffect(() => {
    setTicketSchoolFilter(selectedSchoolId || '');
    setErrorSchoolFilter(selectedSchoolId || '');
    setTicketPage(1);
  }, [selectedSchoolId]);

  const {
    data: tickets = [],
    isFetching: loadingTickets,
    error: ticketErr,
    refetch: refetchTickets,
  } = useGetTicketsQuery({
    schoolId: ticketSchoolFilter,
    status: statusFilter,
    priority: priorityFilter,
  });

  const [createTicket, { isLoading: creating }] = useCreateTicketMutation();
  const [updateTicket, { isLoading: updating }] = useUpdateTicketMutation();
  const {
    data: threadData,
    isFetching: loadingThread,
  } = useGetTicketMessagesQuery(activeThreadTicket?.id, {
    skip: !activeThreadTicket?.id,
  });
  const [addTicketMessage, { isLoading: sendingReply }] = useAddTicketMessageMutation();

  async function handleSendReply(event) {
    event.preventDefault();
    if (!activeThreadTicket || !replyText.trim()) return;
    setBanner(null);
    try {
      await addTicketMessage({
        ticketId: activeThreadTicket.id,
        message: replyText.trim(),
        isInternalNote: replyInternal,
      }).unwrap();
      setReplyText('');
      setBanner({
        type: 'ok',
        text: replyInternal ? 'Internal staff note added to ticket.' : 'Reply sent to school portal.',
      });
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  const {
    data: rawErrors = [],
    isFetching: loadingErrors,
    refetch: refetchErrors,
  } = useGetPlatformErrorsQuery({
    schoolId: errorSchoolFilter,
    statusCode: crashesOnly ? '500' : '',
  });

  async function handleCreateTicket(event) {
    event.preventDefault();
    const targetSchoolId = newTicket.schoolId || (schools[0] ? String(schools[0].id) : '');
    if (!targetSchoolId) return;
    setBanner(null);
    try {
      await createTicket({
        ...compactObject(newTicket),
        schoolId: Number(targetSchoolId),
      }).unwrap();
      setBanner({ type: 'ok', text: 'Support ticket created.' });
      setShowNewTicket(false);
      setNewTicket((prev) => ({
        ...prev,
        raisedByName: '',
        raisedByContact: '',
        subject: '',
        description: '',
      }));
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  function handleTicketAction(ticket, nextStatus) {
    if (nextStatus === 'resolved' || nextStatus === 'closed') {
      setTicketConfirm({ ticket, nextStatus });
      return;
    }
    applyTicketStatus(ticket, nextStatus, undefined);
  }

  async function applyTicketStatus(ticket, nextStatus, note) {
    setTicketConfirm(null);
    setBanner(null);
    try {
      await updateTicket({
        ticketId: ticket.id,
        status: nextStatus,
        ...(note !== undefined ? { resolutionNotes: note } : {}),
      }).unwrap();
      setBanner({ type: 'ok', text: `Ticket ${ticket.ticket_code} moved to ${nextStatus}.` });
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  const PAGE_SIZE = 12;
  const totalTicketPages = Math.max(1, Math.ceil(tickets.length / PAGE_SIZE));
  const safeTicketPage = Math.min(ticketPage, totalTicketPages);
  const pagedTickets = tickets.slice((safeTicketPage - 1) * PAGE_SIZE, safeTicketPage * PAGE_SIZE);

  return (
    <section aria-label="Support Tickets and Software Crash Monitor">
      {banner && <div className={`sa-banner ${banner.type}`} role="status">{banner.text}</div>}
      {ticketErr && showTickets && <div className="sa-banner error" role="alert">{formatApiError(ticketErr)}</div>}

      {showTickets && (
        <div className="sa-card">
        <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 19 }}>
              <Ticket size={18} aria-hidden="true" style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
              School Support Tickets &amp; Reported Issues
            </h2>
            <p className="sa-muted" style={{ margin: '4px 0 0' }}>
              Check problems or bugs raised by any school, assign priority, and track resolution.
            </p>
          </div>
          <div className="sa-actions">
            <select
              aria-label="Filter tickets by school"
              value={ticketSchoolFilter}
              onChange={(e) => {
                setTicketSchoolFilter(e.target.value);
                setTicketPage(1);
              }}
              style={{ minHeight: 38, padding: '6px 10px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--fg)' }}
            >
              <option value="">All Schools</option>
              {schools.map((s) => (
                <option key={s.id} value={String(s.id)}>{s.code}</option>
              ))}
            </select>
            <select
              aria-label="Filter tickets by status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setTicketPage(1);
              }}
              style={{ minHeight: 38, padding: '6px 10px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--fg)' }}
            >
              <option value="">All Statuses</option>
              <option value="open">Open</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
              <option value="closed">Closed</option>
            </select>
            <select
              aria-label="Filter tickets by priority"
              value={priorityFilter}
              onChange={(e) => {
                setPriorityFilter(e.target.value);
                setTicketPage(1);
              }}
              style={{ minHeight: 38, padding: '6px 10px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--fg)' }}
            >
              <option value="">All Priorities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
            <button type="button" className="sa-btn" onClick={refetchTickets} disabled={loadingTickets}>
              <RefreshCw size={15} aria-hidden="true" />
              Refresh
            </button>
            <button
              type="button"
              className="sa-btn primary"
              disabled={schools.length === 0 || creating}
              onClick={() => setShowNewTicket((v) => !v)}
            >
              <Plus size={15} aria-hidden="true" />
              {showNewTicket ? 'Close' : 'Log Ticket'}
            </button>
          </div>
        </div>

        {showNewTicket && (
          <form className="sa-form" onSubmit={handleCreateTicket} style={{ marginBottom: 18, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
            <div className="sa-form-row">
              <div className="sa-field">
                <label htmlFor="tk-school">School</label>
                <select
                  id="tk-school"
                  required
                  value={newTicket.schoolId || (schools[0] ? String(schools[0].id) : '')}
                  onChange={(e) => setNewTicket({ ...newTicket, schoolId: e.target.value })}
                >
                  {schools.map((s) => (
                    <option key={s.id} value={String(s.id)}>{s.name} ({s.code})</option>
                  ))}
                </select>
              </div>
              <div className="sa-field">
                <label htmlFor="tk-cat">Category</label>
                <select id="tk-cat" value={newTicket.category} onChange={(e) => setNewTicket({ ...newTicket, category: e.target.value })}>
                  <option value="bug">Bug / Crash</option>
                  <option value="billing">Billing</option>
                  <option value="access">Login / Access</option>
                  <option value="feature">Feature Request</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="sa-field">
                <label htmlFor="tk-prio">Priority</label>
                <select id="tk-prio" value={newTicket.priority} onChange={(e) => setNewTicket({ ...newTicket, priority: e.target.value })}>
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
            </div>

            <div className="sa-form-row">
              <div className="sa-field">
                <label htmlFor="tk-by">Reported By (School Contact Name)</label>
                <input id="tk-by" required value={newTicket.raisedByName} onChange={(e) => setNewTicket({ ...newTicket, raisedByName: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="tk-contact">Email / Phone (optional)</label>
                <input id="tk-contact" value={newTicket.raisedByContact} onChange={(e) => setNewTicket({ ...newTicket, raisedByContact: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="tk-subj">Subject</label>
                <input id="tk-subj" required value={newTicket.subject} onChange={(e) => setNewTicket({ ...newTicket, subject: e.target.value })} />
              </div>
            </div>

            <div className="sa-field">
              <label htmlFor="tk-desc">Issue Details</label>
              <textarea id="tk-desc" rows={3} required value={newTicket.description} onChange={(e) => setNewTicket({ ...newTicket, description: e.target.value })} />
            </div>

            <div className="sa-actions">
              <button type="submit" className="sa-btn primary" disabled={creating}>Create Ticket</button>
              <button type="button" className="sa-btn" onClick={() => setShowNewTicket(false)}>Cancel</button>
            </div>
          </form>
        )}

        <div className="sa-table-wrap">
          <table className="sa-table">
            <thead>
              <tr>
                <th>Ticket / Created</th>
                <th>School &amp; Reporter</th>
                <th>Issue</th>
                <th>Priority</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {pagedTickets.length === 0 ? (
                <tr>
                  <td colSpan={6} className="sa-muted">
                    {loadingTickets ? 'Loading tickets…' : 'No support tickets match the filters.'}
                  </td>
                </tr>
              ) : (
                pagedTickets.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <strong className="sa-mono">{t.ticket_code}</strong>
                      <div className="sa-muted">{formatDateTime(t.created_at)}</div>
                    </td>
                    <td>
                      <strong>{t.school_name} ({t.school_code})</strong>
                      <div className="sa-muted">
                        {t.raised_by_name}
                        {t.raised_by_contact ? ` · ${t.raised_by_contact}` : ''}
                      </div>
                    </td>
                    <td>
                      <div><strong>{t.subject}</strong> <span className="sa-badge">{t.category}</span></div>
                      <div className="sa-muted">{t.description}</div>
                      {t.resolution_notes && (
                        <div className="sa-muted">Resolution: {t.resolution_notes}</div>
                      )}
                    </td>
                    <td><span className={`sa-badge ${statusTone(t.priority)}`}>{t.priority}</span></td>
                    <td><span className={`sa-badge ${statusTone(t.status)}`}>{t.status}</span></td>
                    <td>
                      <div className="sa-actions">
                        <button
                          type="button"
                          className="sa-btn"
                          onClick={() =>
                            setActiveThreadTicket((prev) => (prev?.id === t.id ? null : t))
                          }
                        >
                          <MessageSquare size={13} aria-hidden="true" />
                          Thread
                        </button>
                        {t.status === 'open' && (
                          <button type="button" className="sa-btn" disabled={updating} onClick={() => handleTicketAction(t, 'in_progress')}>
                            Start Work
                          </button>
                        )}
                        {(t.status === 'open' || t.status === 'in_progress') && (
                          <button type="button" className="sa-btn primary" disabled={updating} onClick={() => handleTicketAction(t, 'resolved')}>
                            Resolve
                          </button>
                        )}
                        {t.status === 'resolved' && (
                          <button type="button" className="sa-btn" disabled={updating} onClick={() => handleTicketAction(t, 'closed')}>
                            Close
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <PaginationControls
          totalItems={tickets.length}
          page={safeTicketPage}
          pageSize={PAGE_SIZE}
          onPageChange={setTicketPage}
        />

        {activeThreadTicket && (
          <div className="sa-subcard" style={{ marginTop: 14 }}>
            <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
              <div>
                <strong>
                  Ticket Conversation — {activeThreadTicket.ticket_code}: {activeThreadTicket.subject}
                </strong>
                <div className="sa-muted" style={{ fontSize: 12 }}>
                  First response:{' '}
                  {activeThreadTicket.first_response_at
                    ? formatDateTime(activeThreadTicket.first_response_at)
                    : 'Awaiting first public reply'}
                </div>
              </div>
              <button
                type="button"
                className="sa-btn"
                onClick={() => setActiveThreadTicket(null)}
              >
                Close Thread
              </button>
            </div>

            <div className="sa-stack" style={{ marginBottom: 12 }}>
              <div className="sa-subcard" style={{ padding: 10 }}>
                <div className="sa-muted" style={{ fontSize: 11.5 }}>
                  Original Report · {activeThreadTicket.raised_by_name} ·{' '}
                  {formatDateTime(activeThreadTicket.created_at)}
                </div>
                <p style={{ margin: '4px 0 0', fontSize: 13 }}>{activeThreadTicket.description}</p>
              </div>
              {loadingThread && <div className="sa-muted">Loading conversation…</div>}
              {(threadData?.messages || []).map((msg) => (
                <div
                  key={msg.id}
                  className="sa-subcard"
                  style={{
                    padding: 10,
                    borderLeft: msg.is_internal_note
                      ? '3px solid var(--amber, #d97706)'
                      : '3px solid var(--blue)',
                  }}
                >
                  <div className="sa-actions" style={{ justifyContent: 'space-between', fontSize: 11.5 }}>
                    <span>
                      <strong>{msg.sender_name}</strong> ({msg.sender_type})
                      {msg.is_internal_note && (
                        <span className="sa-badge warn" style={{ marginLeft: 6 }}>
                          Internal Staff Note
                        </span>
                      )}
                    </span>
                    <span className="sa-muted">{formatDateTime(msg.created_at)}</span>
                  </div>
                  <p style={{ margin: '4px 0 0', fontSize: 13 }}>{msg.message}</p>
                </div>
              ))}
            </div>

            <form className="sa-form" onSubmit={handleSendReply}>
              <div className="sa-field">
                <label htmlFor="tk-reply-msg">Reply / Update</label>
                <textarea
                  id="tk-reply-msg"
                  rows={2}
                  required
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Write a clear response for the school admin or an internal investigation note…"
                />
              </div>
              <div className="sa-actions" style={{ justifyContent: 'space-between' }}>
                <label className="sa-check">
                  <input
                    type="checkbox"
                    checked={replyInternal}
                    onChange={(e) => setReplyInternal(e.target.checked)}
                  />
                  <span>Internal Staff Note (hidden from school admins)</span>
                </label>
                <button type="submit" className="sa-btn primary" disabled={sendingReply}>
                  <Send size={14} aria-hidden="true" />
                  {sendingReply ? 'Sending…' : replyInternal ? 'Save Internal Note' : 'Send Public Reply'}
                </button>
              </div>
            </form>
          </div>
        )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(ticketConfirm)}
        title={
          ticketConfirm
            ? `Mark ticket ${ticketConfirm.ticket.ticket_code} as ${ticketConfirm.nextStatus}?`
            : ''
        }
        description={ticketConfirm?.ticket?.subject || ''}
        confirmLabel={`Confirm ${ticketConfirm?.nextStatus || ''}`}
        tone="primary"
        withReason
        reasonLabel="Resolution Notes"
        defaultReason={ticketConfirm?.ticket?.resolution_notes || 'Issue resolved and verified.'}
        minReasonLength={3}
        onConfirm={(note) => applyTicketStatus(ticketConfirm.ticket, ticketConfirm.nextStatus, note)}
        onCancel={() => setTicketConfirm(null)}
      />

      {showCrashes && (
        <div className="sa-card">
        <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 18 }}>
              <Activity size={17} aria-hidden="true" style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
              Software Crash &amp; Error Monitor
            </h3>
            <p className="sa-muted" style={{ margin: '4px 0 0' }}>
              Automatic backend crash feed (`error_events`) showing which school hit a failure or 5xx error.
            </p>
          </div>
          <div className="sa-actions">
            <label className="sa-check">
              <input
                type="checkbox"
                checked={crashesOnly}
                onChange={(e) => setCrashesOnly(e.target.checked)}
              />
              <span>Server Crashes (5xx) Only</span>
            </label>
            <select
              aria-label="Filter crashes by school"
              value={errorSchoolFilter}
              onChange={(e) => setErrorSchoolFilter(e.target.value)}
              style={{ minHeight: 38, padding: '6px 10px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--fg)' }}
            >
              <option value="">All Schools</option>
              {schools.map((s) => (
                <option key={s.id} value={String(s.id)}>{s.code}</option>
              ))}
            </select>
            <button type="button" className="sa-btn" onClick={refetchErrors} disabled={loadingErrors}>
              <RefreshCw size={14} aria-hidden="true" />
              Reload
            </button>
          </div>
        </div>

        <div className="sa-table-wrap">
          <table className="sa-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>School</th>
                <th>Route</th>
                <th>Status</th>
                <th>Error / Crash Message</th>
                <th>Request ID</th>
              </tr>
            </thead>
            <tbody>
              {rawErrors.length === 0 ? (
                <tr>
                  <td colSpan={6} className="sa-muted">
                    {loadingErrors ? 'Loading crashes…' : 'No crashes recorded for this filter.'}
                  </td>
                </tr>
              ) : (
                rawErrors.map((ev) => (
                  <tr key={ev.id}>
                    <td>{formatDateTime(ev.created_at)}</td>
                    <td>{ev.school_name ? `${ev.school_name} (${ev.school_code})` : 'Platform Core'}</td>
                    <td className="sa-mono">{ev.method} {ev.route}</td>
                    <td>
                      <span className={`sa-badge ${ev.status_code >= 500 ? 'danger' : 'warn'}`}>
                        {ev.status_code}
                      </span>
                    </td>
                    <td>{ev.message}</td>
                    <td className="sa-mono">{ev.request_id || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        </div>
      )}
    </section>
  );
}
