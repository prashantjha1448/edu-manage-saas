import { useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Building2,
  CreditCard,
  Download,
  FileCheck2,
  FolderLock,
  Lock,
  ShieldAlert,
  SlidersHorizontal,
  UserCheck,
} from 'lucide-react';
import ConfirmDialog from './ConfirmDialog.jsx';
import VerificationDocumentsSection from './VerificationDocumentsSection.jsx';
import {
  formatApiError,
  useCreateSchoolAdminMutation,
  useGetSchoolAuditLogsQuery,
  useGetSchoolDetailsQuery,
  useLazyExportSchoolDataQuery,
  useRecordPurchaseMutation,
  useUpdateAccountManagerMutation,
  useUpdateSchoolProfileMutation,
} from '../store/platformApi.js';
import {
  compactObject,
  extractFeatureEntries,
  formatDateTime,
  formatInr,
  normalizeSlug,
  paymentModeLabel,
  statusTone,
  toIsoOrUndefined,
} from '../utils/formatters.js';

const PROFILE_SECTIONS = [
  { id: 'overview', label: 'Overview', icon: Building2 },
  { id: 'info', label: 'School Information', icon: SlidersHorizontal },
  { id: 'verification', label: 'Verification Details', icon: FileCheck2 },
  { id: 'documents', label: 'Documents', icon: FolderLock },
  { id: 'license', label: 'License & Plan', icon: Lock },
  { id: 'admins', label: 'Admins & Users', icon: UserCheck },
  { id: 'billing', label: 'Billing History', icon: CreditCard },
  { id: 'audit', label: 'Activity & Audit History', icon: Activity },
  { id: 'support', label: 'Support & Issues', icon: ShieldAlert },
  { id: 'export', label: 'Data Export', icon: Download },
];

export default function SchoolDetailPanel({
  schoolId,
  plans,
  onClose,
  onEditLicense,
  onQuickStatus,
}) {
  const [section, setSection] = useState('overview');
  const [banner, setBanner] = useState(null);
  const [editConfirmOpen, setEditConfirmOpen] = useState(false);

  const { data, isFetching, error } = useGetSchoolDetailsQuery(schoolId, { skip: !schoolId });
  const { data: auditLogs = [], isFetching: loadingAudits } = useGetSchoolAuditLogsQuery(schoolId, {
    skip: !schoolId,
  });

  const [updateSchoolProfile, { isLoading: savingProfile }] = useUpdateSchoolProfileMutation();
  const [updateAccountManager, { isLoading: savingManager }] = useUpdateAccountManagerMutation();
  const [recordPurchase, { isLoading: savingPurchase }] = useRecordPurchaseMutation();
  const [createSchoolAdmin, { isLoading: savingAdmin }] = useCreateSchoolAdminMutation();
  const [triggerExport, { isFetching: exporting }] = useLazyExportSchoolDataQuery();

  const [profileForm, setProfileForm] = useState({
    name: '',
    email: '',
    phone: '',
    slug: '',
    customDomain: '',
    board: '',
    city: '',
    state: '',
    udiseCode: '',
    affiliationNumber: '',
    addressLine: '',
    pinCode: '',
    registrationType: '',
    registrationName: '',
    registrationNumber: '',
    panNumber: '',
    gstin: '',
    websiteUrl: '',
    authorizedPersonName: '',
    authorizedPersonDesignation: '',
    authorizedPersonPhone: '',
    authorizedPersonEmail: '',
    billingContactName: '',
    billingContactEmail: '',
    billingContactPhone: '',
  });
  const [managerForm, setManagerForm] = useState({
    accountManagerName: '',
    accountManagerEmail: '',
    accountManagerPhone: '',
  });
  const [purchaseForm, setPurchaseForm] = useState({
    planCode: '',
    amountRupees: '',
    paymentMode: 'upi',
    paymentStatus: 'paid',
    paymentReference: '',
    nextDueAt: '',
    nextDueRupees: '',
    notes: '',
  });
  const [adminForm, setAdminForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
  });

  useEffect(() => {
    setSection('overview');
    setBanner(null);
  }, [schoolId]);

  useEffect(() => {
    if (data?.school) {
      setProfileForm({
        name: data.school.name || '',
        email: data.school.email || '',
        phone: data.school.phone || '',
        slug: data.school.slug || '',
        customDomain: data.school.custom_domain || '',
        board: data.school.board || '',
        city: data.school.city || '',
        state: data.school.state || '',
        udiseCode: data.school.udise_code || '',
        affiliationNumber: data.school.affiliation_number || '',
        addressLine: data.school.address_line || '',
        pinCode: data.school.pin_code || '',
        registrationType: data.school.registration_type || '',
        registrationName: data.school.registration_name || '',
        registrationNumber: data.school.registration_number || '',
        panNumber: data.school.pan_number || '',
        gstin: data.school.gstin || '',
        websiteUrl: data.school.website_url || '',
        authorizedPersonName: data.school.authorized_person_name || '',
        authorizedPersonDesignation: data.school.authorized_person_designation || '',
        authorizedPersonPhone: data.school.authorized_person_phone || '',
        authorizedPersonEmail: data.school.authorized_person_email || '',
        billingContactName: data.school.billing_contact_name || '',
        billingContactEmail: data.school.billing_contact_email || '',
        billingContactPhone: data.school.billing_contact_phone || '',
      });
      setManagerForm({
        accountManagerName: data.school.account_manager_name || '',
        accountManagerEmail: data.school.account_manager_email || '',
        accountManagerPhone: data.school.account_manager_phone || '',
      });
      setPurchaseForm((prev) => ({
        ...prev,
        planCode: data.school.plan_code || plans[0]?.code || 'starter',
      }));
    }
  }, [data, plans]);

  if (!schoolId) return null;
  if (isFetching && !data) {
    return <div className="sa-card">Loading school profile…</div>;
  }
  if (error) {
    return (
      <div className="sa-card">
        <div className="sa-banner error" role="alert">{formatApiError(error)}</div>
        <button type="button" className="sa-btn" onClick={onClose}>Back to Schools</button>
      </div>
    );
  }
  if (!data?.school) return null;

  const {
    school,
    admins = [],
    verificationChecks = [],
    documents = [],
    usage = {},
    purchases = [],
    tickets = [],
    recentErrors = [],
  } = data;
  const featureEntries = extractFeatureEntries(school.feature_flags);

  async function confirmProfileSave(reason) {
    setEditConfirmOpen(false);
    setBanner(null);
    try {
      await updateSchoolProfile({
        schoolId: school.id,
        name: profileForm.name.trim(),
        email: profileForm.email.trim(),
        phone: profileForm.phone.trim(),
        slug: normalizeSlug(profileForm.slug),
        customDomain: profileForm.customDomain.trim(),
        board: profileForm.board.trim(),
        city: profileForm.city.trim(),
        state: profileForm.state.trim(),
        udiseCode: profileForm.udiseCode.trim(),
        affiliationNumber: profileForm.affiliationNumber.trim(),
        addressLine: profileForm.addressLine.trim(),
        pinCode: profileForm.pinCode.trim(),
        registrationType: profileForm.registrationType,
        registrationName: profileForm.registrationName.trim(),
        registrationNumber: profileForm.registrationNumber.trim(),
        panNumber: profileForm.panNumber.trim().toUpperCase(),
        gstin: profileForm.gstin.trim().toUpperCase(),
        websiteUrl: profileForm.websiteUrl.trim(),
        authorizedPersonName: profileForm.authorizedPersonName.trim(),
        authorizedPersonDesignation: profileForm.authorizedPersonDesignation.trim(),
        authorizedPersonPhone: profileForm.authorizedPersonPhone.trim(),
        authorizedPersonEmail: profileForm.authorizedPersonEmail.trim(),
        billingContactName: profileForm.billingContactName.trim(),
        billingContactEmail: profileForm.billingContactEmail.trim(),
        billingContactPhone: profileForm.billingContactPhone.trim(),
        reason,
      }).unwrap();
      setBanner({ type: 'ok', text: `School profile updated and audited for ${school.name}.` });
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  async function handleManagerSubmit(event) {
    event.preventDefault();
    setBanner(null);
    try {
      await updateAccountManager({
        schoolId: school.id,
        ...compactObject(managerForm),
      }).unwrap();
      setBanner({ type: 'ok', text: `Updated account handler for ${school.name}.` });
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  async function handlePurchaseSubmit(event) {
    event.preventDefault();
    setBanner(null);
    try {
      const amountPaise = Math.round(Number(purchaseForm.amountRupees) * 100);
      const nextDueAmountPaise = purchaseForm.nextDueRupees
        ? Math.round(Number(purchaseForm.nextDueRupees) * 100)
        : undefined;
      await recordPurchase({
        schoolId: school.id,
        ...compactObject({
          planCode: purchaseForm.planCode,
          amountPaise,
          paymentMode: purchaseForm.paymentMode,
          paymentStatus: purchaseForm.paymentStatus,
          paymentReference: purchaseForm.paymentReference,
          nextDueAt: toIsoOrUndefined(purchaseForm.nextDueAt),
          nextDueAmountPaise,
          notes: purchaseForm.notes,
        }),
      }).unwrap();
      setBanner({ type: 'ok', text: 'Purchase / renewal payment recorded.' });
      setPurchaseForm((prev) => ({
        ...prev,
        amountRupees: '',
        paymentReference: '',
        nextDueAt: '',
        nextDueRupees: '',
        notes: '',
      }));
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  async function handleAdminSubmit(event) {
    event.preventDefault();
    setBanner(null);
    try {
      await createSchoolAdmin({
        schoolId: school.id,
        ...compactObject(adminForm),
      }).unwrap();
      setBanner({ type: 'ok', text: `Added school admin "${adminForm.name}".` });
      setAdminForm({ name: '', email: '', phone: '', password: '' });
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  async function handleDownloadExport() {
    setBanner(null);
    try {
      const payload = await triggerExport(school.id).unwrap();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${school.code.toLowerCase()}-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setBanner({ type: 'ok', text: `Exported sanitized school data bundle for ${school.code}.` });
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  return (
    <div className="sa-card">
      <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
        <div className="sa-actions">
          <button type="button" className="sa-btn" onClick={onClose}>
            <ArrowLeft size={15} aria-hidden="true" />
            All Schools
          </button>
          <div>
            <h1 style={{ margin: 0, fontSize: 21 }}>
              {school.name} ({school.code})
            </h1>
            <div className="sa-muted">
              Slug: {school.slug || '—'} · Domain: {school.custom_domain || '—'} ·{' '}
              {[school.board, school.city, school.state].filter(Boolean).join(' · ') || '—'}
            </div>
          </div>
        </div>
        <div className="sa-actions">
          <span className={`sa-badge ${statusTone(school.license_status)}`}>
            License: {school.license_status || 'unassigned'}
          </span>
          <button type="button" className="sa-btn" onClick={() => onEditLicense(school)}>
            Change / Renew License
          </button>
          {school.license_status !== 'locked' ? (
            <button type="button" className="sa-btn danger" onClick={() => onQuickStatus(school, 'locked')}>
              Suspend School
            </button>
          ) : (
            <button type="button" className="sa-btn primary" onClick={() => onQuickStatus(school, 'active')}>
              Reactivate School
            </button>
          )}
        </div>
      </div>

      {banner && (
        <div className={`sa-banner ${banner.type}`} role="status" aria-live="polite">
          {banner.text}
        </div>
      )}

      <nav className="sa-tabs" aria-label="School Profile Sections">
        {PROFILE_SECTIONS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className="sa-tab"
              aria-current={section === item.id ? 'page' : undefined}
              onClick={() => setSection(item.id)}
            >
              <Icon size={14} aria-hidden="true" />
              {item.label}
            </button>
          );
        })}
      </nav>

      {section === 'overview' && (
        <div>
          <div className="sa-grid" style={{ marginBottom: 16 }}>
            <div className="sa-kpi">
              <span className="sa-muted">Active Software Users</span>
              <strong>{usage.total_users ?? 0}</strong>
              <div className="sa-muted">
                {usage.active_students ?? 0}S · {usage.active_teachers ?? 0}T · {usage.active_staff ?? 0}St · {usage.active_parents ?? 0}P
              </div>
            </div>
            <div className="sa-kpi">
              <span className="sa-muted">Plan &amp; License Expiry</span>
              <strong style={{ fontSize: 20 }}>{school.plan_name || school.plan_code || '—'}</strong>
              <div className="sa-muted">Ends: {formatDateTime(school.license_ends_at)}</div>
            </div>
            <div className="sa-kpi">
              <span className="sa-muted">Next Payment Due</span>
              <strong style={{ fontSize: 20 }}>{formatInr(school.next_due_amount_paise)}</strong>
              <div className="sa-muted">Due: {formatDateTime(school.next_due_at)}</div>
            </div>
            <div className="sa-kpi">
              <span className="sa-muted">Account Manager &amp; Admins</span>
              <strong style={{ fontSize: 18 }}>{school.account_manager_name || 'Unassigned'}</strong>
              <div className="sa-muted">{admins.length} active school admin(s)</div>
            </div>
          </div>

          <div className="sa-subcard">
            <strong style={{ fontSize: 14 }}>Enabled Modules &amp; Features</strong>
            <div className="sa-chips" style={{ marginTop: 8 }}>
              {featureEntries.length === 0 ? (
                <span className="sa-muted">No feature flags configured yet.</span>
              ) : (
                featureEntries.map((f) => (
                  <span key={f.key} className={`sa-chip ${f.enabled ? '' : 'off'}`}>{f.key}</span>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {section === 'info' && (
        <form
          className="sa-form"
          onSubmit={(e) => {
            e.preventDefault();
            setEditConfirmOpen(true);
          }}
        >
          <h2 style={{ margin: 0, fontSize: 17 }}>School Information (Audited Edit)</h2>
          <div className="sa-form-row">
            <div className="sa-field">
              <label htmlFor="sp-name">School Name</label>
              <input id="sp-name" required value={profileForm.name} onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="sp-email">Official Email</label>
              <input id="sp-email" type="email" value={profileForm.email} onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="sp-phone">Official Phone</label>
              <input id="sp-phone" value={profileForm.phone} onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="sp-slug">Subdomain Slug</label>
              <input id="sp-slug" value={profileForm.slug} onChange={(e) => setProfileForm({ ...profileForm, slug: e.target.value })} />
            </div>
          </div>
          <div className="sa-form-row">
            <div className="sa-field">
              <label htmlFor="sp-domain">Custom Domain</label>
              <input id="sp-domain" value={profileForm.customDomain} onChange={(e) => setProfileForm({ ...profileForm, customDomain: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="sp-board">Board</label>
              <input id="sp-board" value={profileForm.board} onChange={(e) => setProfileForm({ ...profileForm, board: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="sp-city">City</label>
              <input id="sp-city" value={profileForm.city} onChange={(e) => setProfileForm({ ...profileForm, city: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="sp-state">State</label>
              <input id="sp-state" value={profileForm.state} onChange={(e) => setProfileForm({ ...profileForm, state: e.target.value })} />
            </div>
          </div>
          <div className="sa-form-row">
            <div className="sa-field">
              <label htmlFor="sp-udise">UDISE+ Code</label>
              <input id="sp-udise" value={profileForm.udiseCode} onChange={(e) => setProfileForm({ ...profileForm, udiseCode: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="sp-affil">Affiliation Number</label>
              <input id="sp-affil" value={profileForm.affiliationNumber} onChange={(e) => setProfileForm({ ...profileForm, affiliationNumber: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="sp-addr">Full Address</label>
              <input id="sp-addr" value={profileForm.addressLine} onChange={(e) => setProfileForm({ ...profileForm, addressLine: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="sp-pin">PIN Code</label>
              <input id="sp-pin" value={profileForm.pinCode} onChange={(e) => setProfileForm({ ...profileForm, pinCode: e.target.value })} />
            </div>
          </div>
          <div className="sa-form-row">
            <div className="sa-field">
              <label htmlFor="sp-regtype">Registration Type</label>
              <select id="sp-regtype" value={profileForm.registrationType} onChange={(e) => setProfileForm({ ...profileForm, registrationType: e.target.value })}>
                <option value="">Not specified</option>
                <option value="trust">Trust</option>
                <option value="society">Society</option>
                <option value="company">Company</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div className="sa-field">
              <label htmlFor="sp-regname">Registration Name</label>
              <input id="sp-regname" value={profileForm.registrationName} onChange={(e) => setProfileForm({ ...profileForm, registrationName: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="sp-regnum">Registration Number</label>
              <input id="sp-regnum" value={profileForm.registrationNumber} onChange={(e) => setProfileForm({ ...profileForm, registrationNumber: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="sp-pan">School / Trust PAN</label>
              <input id="sp-pan" value={profileForm.panNumber} onChange={(e) => setProfileForm({ ...profileForm, panNumber: e.target.value.toUpperCase() })} />
            </div>
          </div>
          <div className="sa-form-row">
            <div className="sa-field">
              <label htmlFor="sp-gstin">GSTIN</label>
              <input id="sp-gstin" value={profileForm.gstin} onChange={(e) => setProfileForm({ ...profileForm, gstin: e.target.value.toUpperCase() })} />
            </div>
            <div className="sa-field">
              <label htmlFor="sp-web">Website</label>
              <input id="sp-web" value={profileForm.websiteUrl} onChange={(e) => setProfileForm({ ...profileForm, websiteUrl: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="sp-auth-name">Authorized Signatory Name</label>
              <input id="sp-auth-name" value={profileForm.authorizedPersonName} onChange={(e) => setProfileForm({ ...profileForm, authorizedPersonName: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="sp-bill-email">Billing Contact Email</label>
              <input id="sp-bill-email" type="email" value={profileForm.billingContactEmail} onChange={(e) => setProfileForm({ ...profileForm, billingContactEmail: e.target.value })} />
            </div>
          </div>
          <div className="sa-actions">
            <button type="submit" className="sa-btn primary" disabled={savingProfile}>
              Edit School Details
            </button>
          </div>
        </form>
      )}

      {section === 'verification' && (
        <div className="sa-stack">
          <div className="sa-subcard">
            <div className="sa-actions" style={{ justifyContent: 'space-between' }}>
              <div>
                <h2 style={{ margin: '0 0 6px', fontSize: 17 }}>Verification Details</h2>
                <div className="sa-muted">
                  Status: <strong>{school.verification_status || 'active'}</strong> · Board: <strong>{school.board || '—'}</strong> · UDISE: <strong className="sa-mono">{school.udise_code || '—'}</strong> · Affiliation: <strong className="sa-mono">{school.affiliation_number || '—'}</strong>
                </div>
                {school.verified_at && (
                  <div className="sa-muted" style={{ marginTop: 4 }}>
                    Verified At: {formatDateTime(school.verified_at)}{school.verified_by_name ? ` by ${school.verified_by_name}` : ''}
                  </div>
                )}
              </div>
              <span className={`sa-badge ${statusTone(school.verification_status || 'active')}`}>
                {school.verification_status || 'active'}
              </span>
            </div>
          </div>

          <VerificationDocumentsSection
            mode="school"
            entityId={school.id}
            verificationChecks={verificationChecks}
            documents={documents}
            sectionMode="checks"
            onStatusBanner={setBanner}
          />
        </div>
      )}

      {section === 'documents' && (
        <VerificationDocumentsSection
          mode="school"
          entityId={school.id}
          verificationChecks={verificationChecks}
          documents={documents}
          sectionMode="documents"
          onStatusBanner={setBanner}
        />
      )}

      {section === 'license' && (
        <div className="sa-subcard">
          <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 17 }}>License &amp; Plan Controls</h2>
              <div className="sa-muted">
                Plan: {school.plan_name || school.plan_code || 'Unassigned'} · Status: {school.license_status || 'none'} · Max Students: {school.max_students ?? '—'} · Storage: {school.max_storage_mb ?? '—'} MB
              </div>
            </div>
            <div className="sa-actions">
              <button type="button" className="sa-btn primary" onClick={() => onEditLicense(school)}>
                Change Plan / Limits / Modules / Renew
              </button>
              {school.license_status !== 'locked' ? (
                <button type="button" className="sa-btn danger" onClick={() => onQuickStatus(school, 'locked')}>
                  Suspend School
                </button>
              ) : (
                <button type="button" className="sa-btn primary" onClick={() => onQuickStatus(school, 'active')}>
                  Reactivate School
                </button>
              )}
            </div>
          </div>
          <div className="sa-muted" style={{ marginBottom: 8 }}>
            Starts: {formatDateTime(school.license_starts_at)} · Ends: {formatDateTime(school.license_ends_at)} · Grace: {formatDateTime(school.grace_ends_at)}
          </div>
          <div className="sa-chips">
            {featureEntries.map((f) => (
              <span key={f.key} className={`sa-chip ${f.enabled ? '' : 'off'}`}>{f.key}</span>
            ))}
          </div>
        </div>
      )}

      {section === 'admins' && (
        <div className="sa-two-col">
          <div className="sa-subcard">
            <h2 style={{ margin: '0 0 10px', fontSize: 16 }}>Account Manager (Platform Team)</h2>
            <form className="sa-form" onSubmit={handleManagerSubmit}>
              <div className="sa-field">
                <label htmlFor="mgr-name">Handler Full Name</label>
                <input id="mgr-name" required value={managerForm.accountManagerName} onChange={(e) => setManagerForm({ ...managerForm, accountManagerName: e.target.value })} />
              </div>
              <div className="sa-form-row">
                <div className="sa-field">
                  <label htmlFor="mgr-email">Email</label>
                  <input id="mgr-email" type="email" value={managerForm.accountManagerEmail} onChange={(e) => setManagerForm({ ...managerForm, accountManagerEmail: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="mgr-phone">Phone</label>
                  <input id="mgr-phone" value={managerForm.accountManagerPhone} onChange={(e) => setManagerForm({ ...managerForm, accountManagerPhone: e.target.value })} />
                </div>
              </div>
              <button type="submit" className="sa-btn primary" disabled={savingManager}>Save Account Handler</button>
            </form>
          </div>

          <div className="sa-subcard">
            <h2 style={{ margin: '0 0 10px', fontSize: 16 }}>School Administrators ({admins.length})</h2>
            {admins.filter((a) => a.is_active).length < 2 && (
              <div className="sa-banner warn" role="status">
                Fewer than 2 active school admins configured. Recommend inviting a backup administrator (48h token invites in Phase 4).
              </div>
            )}
            <div className="sa-table-wrap" style={{ marginBottom: 12 }}>
              <table className="sa-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Contact</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {admins.length === 0 ? (
                    <tr><td colSpan={3} className="sa-muted">No school admin assigned yet.</td></tr>
                  ) : (
                    admins.map((a) => (
                      <tr key={a.id}>
                        <td><strong>{a.name}</strong></td>
                        <td>{a.email || a.phone || '—'}</td>
                        <td><span className={`sa-badge ${a.is_active ? 'ok' : 'danger'}`}>{a.is_active ? 'active' : 'inactive'}</span></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <form className="sa-form" onSubmit={handleAdminSubmit}>
              <div className="sa-form-row">
                <div className="sa-field">
                  <label htmlFor="det-adm-name">Admin Name</label>
                  <input id="det-adm-name" required value={adminForm.name} onChange={(e) => setAdminForm({ ...adminForm, name: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="det-adm-email">Email</label>
                  <input id="det-adm-email" type="email" value={adminForm.email} onChange={(e) => setAdminForm({ ...adminForm, email: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="det-adm-phone">Phone</label>
                  <input id="det-adm-phone" value={adminForm.phone} onChange={(e) => setAdminForm({ ...adminForm, phone: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="det-adm-pw">Temporary Password (replaced by invite in Phase 4)</label>
                  <input id="det-adm-pw" type="password" required minLength={8} value={adminForm.password} onChange={(e) => setAdminForm({ ...adminForm, password: e.target.value })} />
                </div>
              </div>
              <button type="submit" className="sa-btn" disabled={savingAdmin}>Add School Admin</button>
            </form>
          </div>
        </div>
      )}

      {section === 'billing' && (
        <div className="sa-subcard">
          <h2 style={{ margin: '0 0 10px', fontSize: 17 }}>Billing History &amp; Next Due ({purchases.length})</h2>
          <div className="sa-table-wrap" style={{ marginBottom: 14 }}>
            <table className="sa-table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Plan</th>
                  <th>Amount</th>
                  <th>Mode</th>
                  <th>Reference</th>
                  <th>Paid At</th>
                  <th>Next Due</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {purchases.length === 0 ? (
                  <tr><td colSpan={8} className="sa-muted">No purchases recorded for this school yet.</td></tr>
                ) : (
                  purchases.map((p) => (
                    <tr key={p.id}>
                      <td className="sa-mono">{p.invoice_number}</td>
                      <td>{p.plan_name || p.plan_code || '—'}</td>
                      <td><strong>{formatInr(p.amount_paise)}</strong></td>
                      <td><span className="sa-badge">{paymentModeLabel(p.payment_mode)}</span></td>
                      <td className="sa-mono">{p.payment_reference || '—'}</td>
                      <td>{formatDateTime(p.paid_at)}</td>
                      <td>{formatDateTime(p.next_due_at)}</td>
                      <td><span className={`sa-badge ${statusTone(p.payment_status)}`}>{p.payment_status}</span></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <form className="sa-form" onSubmit={handlePurchaseSubmit}>
            <strong style={{ fontSize: 14 }}>Record Purchase / Renewal Payment</strong>
            <div className="sa-form-row">
              <div className="sa-field">
                <label htmlFor="det-pay-plan">Plan</label>
                <select id="det-pay-plan" value={purchaseForm.planCode} onChange={(e) => setPurchaseForm({ ...purchaseForm, planCode: e.target.value })}>
                  {plans.map((p) => (
                    <option key={p.code} value={p.code}>{p.name}</option>
                  ))}
                </select>
              </div>
              <div className="sa-field">
                <label htmlFor="det-pay-amt">Amount (INR)</label>
                <input id="det-pay-amt" type="number" min={0} step="0.01" required value={purchaseForm.amountRupees} onChange={(e) => setPurchaseForm({ ...purchaseForm, amountRupees: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="det-pay-mode">Payment Mode</label>
                <select id="det-pay-mode" value={purchaseForm.paymentMode} onChange={(e) => setPurchaseForm({ ...purchaseForm, paymentMode: e.target.value })}>
                  <option value="upi">UPI</option>
                  <option value="card">Card</option>
                  <option value="cash">Cash</option>
                  <option value="bank_transfer">Bank Transfer</option>
                </select>
              </div>
              <div className="sa-field">
                <label htmlFor="det-pay-ref">UTR / Txn / Receipt #</label>
                <input id="det-pay-ref" value={purchaseForm.paymentReference} onChange={(e) => setPurchaseForm({ ...purchaseForm, paymentReference: e.target.value })} />
              </div>
            </div>
            <div className="sa-form-row">
              <div className="sa-field">
                <label htmlFor="det-next-due">Next Due Date</label>
                <input id="det-next-due" type="datetime-local" value={purchaseForm.nextDueAt} onChange={(e) => setPurchaseForm({ ...purchaseForm, nextDueAt: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="det-next-amt">Next Due Amount (INR)</label>
                <input id="det-next-amt" type="number" min={0} step="0.01" value={purchaseForm.nextDueRupees} onChange={(e) => setPurchaseForm({ ...purchaseForm, nextDueRupees: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="det-pay-notes">Notes</label>
                <input id="det-pay-notes" value={purchaseForm.notes} onChange={(e) => setPurchaseForm({ ...purchaseForm, notes: e.target.value })} />
              </div>
            </div>
            <button type="submit" className="sa-btn primary" disabled={savingPurchase}>Record Payment</button>
          </form>
        </div>
      )}

      {section === 'audit' && (
        <div className="sa-subcard">
          <h2 style={{ margin: '0 0 10px', fontSize: 17 }}>Activity &amp; Audit History</h2>
          <div className="sa-table-wrap">
            <table className="sa-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Reason</th>
                  <th>Before / After</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="sa-muted">
                      {loadingAudits ? 'Loading audit trail…' : 'No audit events recorded for this school yet.'}
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td>{formatDateTime(log.created_at)}</td>
                      <td>{log.actor_name}</td>
                      <td className="sa-mono">{log.action}</td>
                      <td>{log.reason || '—'}</td>
                      <td className="sa-mono">
                        {log.before_state || log.after_state
                          ? JSON.stringify({ before: log.before_state, after: log.after_state })
                          : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'support' && (
        <div className="sa-two-col">
          <div className="sa-subcard">
            <h2 style={{ margin: '0 0 8px', fontSize: 16 }}>Support Tickets ({tickets.length})</h2>
            {tickets.length === 0 ? (
              <p className="sa-muted" style={{ margin: 0 }}>No tickets raised by this school.</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
                {tickets.map((t) => (
                  <li key={t.id} style={{ marginBottom: 6 }}>
                    <span className={`sa-badge ${statusTone(t.status)}`}>{t.status}</span>{' '}
                    <span className={`sa-badge ${statusTone(t.priority)}`}>{t.priority}</span>{' '}
                    <strong>{t.subject}</strong> — {t.description}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="sa-subcard">
            <h2 style={{ margin: '0 0 8px', fontSize: 16 }}>Recent Errors / Crashes ({recentErrors.length})</h2>
            {recentErrors.length === 0 ? (
              <p className="sa-muted" style={{ margin: 0 }}>No crash or error events recorded for this school.</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
                {recentErrors.map((ev) => (
                  <li key={ev.id} style={{ marginBottom: 6 }}>
                    <span className={`sa-badge ${ev.status_code >= 500 ? 'danger' : 'warn'}`}>{ev.status_code}</span>{' '}
                    <span className="sa-mono">{ev.method} {ev.route}</span> — {ev.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {section === 'export' && (
        <div className="sa-subcard">
          <h2 style={{ margin: '0 0 8px', fontSize: 17 }}>Export School Data</h2>
          <p className="sa-muted">
            Generates a sanitized JSON bundle (profile, license, non-secret admin contacts, billing history, support tickets, usage snapshots, and audit history). Never includes password hashes, TOTP secrets, or refresh tokens.
          </p>
          <button type="button" className="sa-btn primary" disabled={exporting} onClick={handleDownloadExport}>
            <Download size={15} aria-hidden="true" />
            {exporting ? 'Preparing Export…' : 'Export School Data (JSON)'}
          </button>
        </div>
      )}

      <ConfirmDialog
        open={editConfirmOpen}
        title={`Confirm changes to ${school.name}?`}
        description="School profile updates write before/after snapshots to the audit log."
        confirmLabel="Save Audited Update"
        withReason
        reasonLabel="Audit Reason (min 3 chars)"
        defaultReason="Updated school profile information"
        minReasonLength={3}
        onConfirm={confirmProfileSave}
        onCancel={() => setEditConfirmOpen(false)}
      />
    </div>
  );
}
