import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw } from 'lucide-react';
import { platformData } from '../api/platformClient.js';
import { compactObject, formatDateTime, normalizeSlug, statusTone } from '../utils/formatters.js';

const LEAD_FILTERS = ['', 'pending', 'contacted', 'provisioned', 'rejected'];

export default function LeadsPanel({ plans, onProvisioned }) {
  const [statusFilter, setStatusFilter] = useState('');
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState(null);

  const [provisioningLead, setProvisioningLead] = useState(null);
  const [provForm, setProvForm] = useState(null);

  const loadLeads = useCallback(async () => {
    setLoading(true);
    try {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
      const data = await platformData(`/platform/inquiries${qs}`);
      setLeads(Array.isArray(data) ? data : []);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadLeads();
  }, [loadLeads]);

  async function handleStatusUpdate(lead, nextStatus) {
    setBusy(true);
    setBanner(null);
    try {
      await platformData(`/platform/inquiries/${lead.id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      setBanner({ type: 'ok', text: `Marked lead ${lead.reference_code} as ${nextStatus}.` });
      await loadLeads();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  function openProvisionModal(lead) {
    const baseSlug = normalizeSlug(lead.preferred_slug || lead.school_name);
    setProvisioningLead(lead);
    setProvForm({
      schoolCode: (baseSlug || 'SCHOOL').toUpperCase().replace(/-/g, '').slice(0, 12),
      slug: baseSlug,
      customDomain: lead.preferred_domain || '',
      adminName: lead.contact_name || '',
      adminEmail: lead.contact_email || '',
      adminPhone: lead.contact_phone || '',
      adminPassword: '',
      primaryColor: '#0071e3',
      planCode: plans[0]?.code || 'starter',
      reviewNotes: '',
    });
  }

  async function handleProvision(event) {
    event.preventDefault();
    if (!provisioningLead || !provForm) return;
    setBusy(true);
    setBanner(null);
    try {
      const payload = compactObject({
        ...provForm,
        slug: normalizeSlug(provForm.slug || provForm.schoolCode),
      });
      await platformData(`/platform/inquiries/${provisioningLead.id}/provision`, {
        method: 'POST',
        body: payload,
      });
      setBanner({
        type: 'ok',
        text: `Provisioned "${provisioningLead.school_name}" (${payload.schoolCode}) from lead ${provisioningLead.reference_code}.`,
      });
      setProvisioningLead(null);
      setProvForm(null);
      await loadLeads();
      if (onProvisioned) await onProvisioned();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Demo Leads and Provisioning">
      {banner && (
        <div className={`sa-banner ${banner.type}`} role="status" aria-live="polite">
          {banner.text}
        </div>
      )}

      <div className="sa-card">
        <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 19 }}>School Demo Leads</h2>
            <p className="sa-muted" style={{ margin: '4px 0 0' }}>
              Leads submitted from the public landing page. Review, update status, or provision directly.
            </p>
          </div>
          <div className="sa-actions">
            <label htmlFor="lead-filter" className="sa-muted">Filter:</label>
            <select
              id="lead-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ minHeight: 38, padding: '6px 12px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--fg)' }}
            >
              {LEAD_FILTERS.map((st) => (
                <option key={st || 'all'} value={st}>
                  {st ? st.toUpperCase() : 'All Leads'}
                </option>
              ))}
            </select>
            <button type="button" className="sa-btn" onClick={loadLeads} disabled={loading || busy}>
              <RefreshCw size={15} aria-hidden="true" />
              Refresh
            </button>
          </div>
        </div>

        <div className="sa-table-wrap">
          <table className="sa-table">
            <thead>
              <tr>
                <th>Ref / Created</th>
                <th>School</th>
                <th>Contact</th>
                <th>Preferred Subdomain</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {leads.length === 0 ? (
                <tr>
                  <td colSpan={6} className="sa-muted">
                    {loading ? 'Loading leads…' : 'No demo leads match this filter.'}
                  </td>
                </tr>
              ) : (
                leads.map((lead) => (
                  <tr key={lead.id}>
                    <td>
                      <strong className="sa-mono">{lead.reference_code}</strong>
                      <div className="sa-muted">{formatDateTime(lead.created_at)}</div>
                    </td>
                    <td>
                      <strong>{lead.school_name}</strong>
                      <div className="sa-muted">
                        {[lead.board, lead.city, lead.state].filter(Boolean).join(' · ') || '—'}
                        {lead.student_count_estimate ? ` · ~${lead.student_count_estimate} students` : ''}
                      </div>
                      {lead.message && <div className="sa-muted">{lead.message}</div>}
                    </td>
                    <td>
                      <div>{lead.contact_name}</div>
                      <div className="sa-muted">{lead.contact_email || lead.contact_phone || '—'}</div>
                    </td>
                    <td>
                      <div>{lead.preferred_slug || '—'}</div>
                      {lead.preferred_domain && <div className="sa-muted">{lead.preferred_domain}</div>}
                    </td>
                    <td>
                      <span className={`sa-badge ${statusTone(lead.status)}`}>{lead.status}</span>
                      {lead.provisioned_school_code && (
                        <div className="sa-muted">Code: {lead.provisioned_school_code}</div>
                      )}
                    </td>
                    <td>
                      <div className="sa-actions">
                        {lead.status !== 'provisioned' && (
                          <>
                            <button type="button" className="sa-btn primary" onClick={() => openProvisionModal(lead)} disabled={busy}>
                              <CheckCircle2 size={14} aria-hidden="true" />
                              Provision
                            </button>
                            <button type="button" className="sa-btn" onClick={() => handleStatusUpdate(lead, 'contacted')} disabled={busy}>
                              Contacted
                            </button>
                            <button type="button" className="sa-btn danger" onClick={() => handleStatusUpdate(lead, 'rejected')} disabled={busy}>
                              Reject
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {provisioningLead && provForm && (
        <form className="sa-card sa-form" onSubmit={handleProvision}>
          <h3 style={{ margin: 0, fontSize: 17 }}>
            Provision School From Lead {provisioningLead.reference_code} ({provisioningLead.school_name})
          </h3>
          <div className="sa-form-row">
            <div className="sa-field">
              <label htmlFor="prov-code">School Code</label>
              <input id="prov-code" required value={provForm.schoolCode} onChange={(e) => setProvForm({ ...provForm, schoolCode: e.target.value.toUpperCase() })} />
            </div>
            <div className="sa-field">
              <label htmlFor="prov-slug">Subdomain Slug</label>
              <input id="prov-slug" required value={provForm.slug} onChange={(e) => setProvForm({ ...provForm, slug: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="prov-plan">Plan</label>
              <select id="prov-plan" value={provForm.planCode} onChange={(e) => setProvForm({ ...provForm, planCode: e.target.value })}>
                {plans.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sa-field">
              <label htmlFor="prov-domain">Custom Domain (optional)</label>
              <input id="prov-domain" value={provForm.customDomain} onChange={(e) => setProvForm({ ...provForm, customDomain: e.target.value })} />
            </div>
          </div>

          <div className="sa-form-row">
            <div className="sa-field">
              <label htmlFor="prov-aname">Admin Name</label>
              <input id="prov-aname" required value={provForm.adminName} onChange={(e) => setProvForm({ ...provForm, adminName: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="prov-aemail">Admin Email</label>
              <input id="prov-aemail" type="email" value={provForm.adminEmail} onChange={(e) => setProvForm({ ...provForm, adminEmail: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="prov-aphone">Admin Phone</label>
              <input id="prov-aphone" value={provForm.adminPhone} onChange={(e) => setProvForm({ ...provForm, adminPhone: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="prov-apw">Temporary Admin Password</label>
              <input id="prov-apw" type="password" required minLength={8} value={provForm.adminPassword} onChange={(e) => setProvForm({ ...provForm, adminPassword: e.target.value })} />
            </div>
          </div>

          <div className="sa-field">
            <label htmlFor="prov-notes">Review Notes (optional)</label>
            <input id="prov-notes" value={provForm.reviewNotes} onChange={(e) => setProvForm({ ...provForm, reviewNotes: e.target.value })} />
          </div>

          <div className="sa-actions">
            <button type="submit" className="sa-btn primary" disabled={busy}>
              Confirm Provisioning
            </button>
            <button
              type="button"
              className="sa-btn"
              onClick={() => {
                setProvisioningLead(null);
                setProvForm(null);
              }}
              disabled={busy}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
