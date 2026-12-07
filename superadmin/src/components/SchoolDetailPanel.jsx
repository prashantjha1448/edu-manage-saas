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
  useApplyLicenseLifecycleMutation,
  useCreateSchoolAdminMutation,
  useGetSchoolAdminGovernanceQuery,
  useGetSchoolAuditLogsQuery,
  useGetSchoolDetailsQuery,
  useLazyExportSchoolDataQuery,
  useOverrideSchoolModuleMutation,
  useRecordPurchaseMutation,
  useRecoverSchoolAdmin2faMutation,
  useRevokeSchoolAdminInviteMutation,
  useTransferPrimaryAdminMutation,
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
  const { data: adminGovernance, isFetching: loadingGovernance } = useGetSchoolAdminGovernanceQuery(schoolId, {
    skip: !schoolId || section !== 'admins',
  });

  const [updateSchoolProfile, { isLoading: savingProfile }] = useUpdateSchoolProfileMutation();
  const [updateAccountManager, { isLoading: savingManager }] = useUpdateAccountManagerMutation();
  const [recordPurchase, { isLoading: savingPurchase }] = useRecordPurchaseMutation();
  const [createSchoolAdmin, { isLoading: savingAdmin }] = useCreateSchoolAdminMutation();
  const [revokeSchoolAdminInvite, { isLoading: revokingInvite }] = useRevokeSchoolAdminInviteMutation();
  const [transferPrimaryAdmin, { isLoading: transferringPrimary }] = useTransferPrimaryAdminMutation();
  const [recoverSchoolAdmin2fa, { isLoading: recovering2fa }] = useRecoverSchoolAdmin2faMutation();
  const [applyLicenseLifecycle, { isLoading: savingLifecycle }] = useApplyLicenseLifecycleMutation();
  const [overrideSchoolModule, { isLoading: savingModule }] = useOverrideSchoolModuleMutation();
  const [triggerExport, { isFetching: exporting }] = useLazyExportSchoolDataQuery();

  const [licenseConfirm, setLicenseConfirm] = useState(null);
  const [adminConfirm, setAdminConfirm] = useState(null);
  const [issuedInvite, setIssuedInvite] = useState(null);
  const [recoveryMethod, setRecoveryMethod] = useState('video_kyc_callback');
  const [revokePrevSessions, setRevokePrevSessions] = useState(true);
  const [licForm, setLicForm] = useState({
    planCode: 'starter',
    maxStudents: '500',
    maxTeachers: '50',
    maxAdmins: '3',
    maxStorageMb: '5120',
    billingCycle: 'annual',
    customPriceInr: '',
    paymentStatus: 'paid',
  });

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
    designation: 'Principal / School Admin',
    isPrimaryAdmin: false,
  });

  useEffect(() => {
    setSection('overview');
    setBanner(null);
    setIssuedInvite(null);
    setAdminConfirm(null);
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
      setLicForm({
        planCode: data.school.plan_code || plans[0]?.code || 'starter',
        maxStudents: String(data.school.max_students ?? 500),
        maxTeachers: String(data.school.max_teachers ?? 50),
        maxAdmins: String(data.school.max_admins ?? 3),
        maxStorageMb: String(data.school.max_storage_mb ?? 5120),
        billingCycle: data.school.billing_cycle || 'annual',
        customPriceInr:
          data.school.custom_price_paise !== null && data.school.custom_price_paise !== undefined
            ? String(Math.round(Number(data.school.custom_price_paise) / 100))
            : '',
        paymentStatus: data.school.payment_status || 'paid',
      });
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
    licenseHistory = [],
    moduleOverrides = [],
    centralModules = [],
    usage = {},
    purchases = [],
    tickets = [],
    recentErrors = [],
  } = data;
  const featureEntries = extractFeatureEntries(school.feature_flags);
  const overrideMap = new Map(moduleOverrides.map((ov) => [ov.module_code, ov]));

  async function confirmLicenseAction(reason) {
    if (!licenseConfirm) return;
    const cfg = licenseConfirm;
    setLicenseConfirm(null);
    setBanner(null);
    try {
      if (cfg.kind === 'module') {
        await overrideSchoolModule({
          schoolId: school.id,
          moduleCode: cfg.moduleCode,
          isEnabled: cfg.isEnabled,
          reason,
        }).unwrap();
        setBanner({
          type: 'ok',
          text: `Module "${cfg.moduleCode}" ${cfg.isEnabled ? 'enabled' : 'disabled'} via override for ${school.name}.`,
        });
      } else {
        await applyLicenseLifecycle({
          schoolId: school.id,
          ...cfg.payload,
          reason,
        }).unwrap();
        setBanner({
          type: 'ok',
          text: `License updated (${cfg.payload.action}) and recorded in immutable history.`,
        });
      }
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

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
    setIssuedInvite(null);
    try {
      const result = await createSchoolAdmin({
        schoolId: school.id,
        ...compactObject({
          name: adminForm.name,
          email: adminForm.email,
          phone: adminForm.phone,
          designation: adminForm.designation,
        }),
        isPrimaryAdmin: Boolean(adminForm.isPrimaryAdmin),
      }).unwrap();
      const baseWebUrl = import.meta.env.VITE_SCHOOL_WEB_URL || window.location.origin;
      setIssuedInvite({
        name: adminForm.name,
        email: adminForm.email,
        inviteUrl: result?.inviteToken
          ? `${baseWebUrl.replace(/\/$/, '')}/admin-invite/${result.inviteToken}`
          : '',
        expiresAt: result?.invitation?.expires_at || '',
        warning: result?.warningFewerThanTwoAdmins,
      });
      setBanner({
        type: 'ok',
        text: `Issued 48h passwordless onboarding invite for "${adminForm.name}". Only SHA-256 token hash is stored.`,
      });
      setAdminForm({
        name: '',
        email: '',
        phone: '',
        designation: 'Principal / School Admin',
        isPrimaryAdmin: false,
      });
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  async function confirmAdminAction(reason) {
    if (!adminConfirm || !school) return;
    const cfg = adminConfirm;
    setAdminConfirm(null);
    setBanner(null);
    try {
      if (cfg.kind === 'revoke_invite') {
        await revokeSchoolAdminInvite({
          schoolId: school.id,
          invitationId: cfg.invitation.id,
          reason,
        }).unwrap();
        setBanner({ type: 'ok', text: `Revoked pending admin invite for ${cfg.invitation.email}.` });
      } else if (cfg.kind === 'transfer_primary') {
        const res = await transferPrimaryAdmin({
          schoolId: school.id,
          toUserId: cfg.admin.id,
          revokePreviousAdminSessions: Boolean(revokePrevSessions),
          reason,
        }).unwrap();
        setBanner({
          type: 'ok',
          text: `Primary Admin transferred to ${cfg.admin.name}. Revoked ${res?.revokedSessionsCount ?? 0} previous session(s).`,
        });
      } else if (cfg.kind === 'recover_2fa') {
        const res = await recoverSchoolAdmin2fa({
          schoolId: school.id,
          userId: cfg.admin.id,
          verificationMethod: recoveryMethod,
          reason,
        }).unwrap();
        setBanner({
          type: 'ok',
          text: `2FA recovery completed for ${cfg.admin.name} (${res?.revokedSessionsCount ?? 0} session(s) revoked). Mandatory TOTP setup is required at next login.`,
        });
      }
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
        <div className="sa-stack">
          <div className="sa-subcard">
            <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 17 }}>License Lifecycle &amp; Subscription Controls</h2>
                <div className="sa-muted" style={{ marginTop: 4 }}>
                  Verification Status:{' '}
                  <span className={`sa-badge ${statusTone(school.verification_status || 'active')}`}>
                    {school.verification_status || 'active'}
                  </span>{' '}
                  · License Status:{' '}
                  <span className={`sa-badge ${statusTone(school.license_status)}`}>
                    {school.license_status || 'unassigned'}
                  </span>{' '}
                  · Plan: <strong>{school.plan_name || school.plan_code || 'Unassigned'}</strong>
                </div>
              </div>
              <div className="sa-actions">
                <button
                  type="button"
                  className="sa-btn primary"
                  disabled={savingLifecycle}
                  onClick={() =>
                    setLicenseConfirm({
                      kind: 'lifecycle',
                      title: `Renew ${school.name} License (+1 Year)?`,
                      description: 'Extends expiry by 365 days, activates license, and records snapshot in license history.',
                      defaultReason: 'Annual subscription renewed',
                      payload: { action: 'renewed', extendDays: 365, paymentStatus: 'paid' },
                    })
                  }
                >
                  Renew (+1 Year)
                </button>
                <button
                  type="button"
                  className="sa-btn"
                  disabled={savingLifecycle}
                  onClick={() =>
                    setLicenseConfirm({
                      kind: 'lifecycle',
                      title: `Extend ${school.name} License (+30 Days)?`,
                      description: 'Extends license expiry by 30 days and logs immutable snapshot.',
                      defaultReason: '30-day renewal grace extension granted',
                      payload: { action: 'extended', extendDays: 30 },
                    })
                  }
                >
                  Extend (+30d)
                </button>
                {school.license_status !== 'suspended' && school.license_status !== 'locked' ? (
                  <button
                    type="button"
                    className="sa-btn danger"
                    disabled={savingLifecycle}
                    onClick={() =>
                      setLicenseConfirm({
                        kind: 'lifecycle',
                        tone: 'danger',
                        title: `Suspend ${school.name} License?`,
                        description: 'Verification status remains unchanged while license access is suspended.',
                        defaultReason: 'License suspended pending compliance or billing review',
                        payload: { action: 'suspended' },
                      })
                    }
                  >
                    Suspend License
                  </button>
                ) : (
                  <button
                    type="button"
                    className="sa-btn primary"
                    disabled={savingLifecycle}
                    onClick={() =>
                      setLicenseConfirm({
                        kind: 'lifecycle',
                        title: `Reactivate ${school.name} License?`,
                        description: 'Restores active license access and clears suspension timestamp.',
                        defaultReason: 'Subscription dues / compliance resolved',
                        payload: { action: 'reactivated' },
                      })
                    }
                  >
                    Reactivate License
                  </button>
                )}
              </div>
            </div>

            <div className="sa-kpis" style={{ marginBottom: 14 }}>
              <div className="sa-kpi">
                <span className="sa-muted">Students Quota</span>
                <strong>{usage.active_students ?? 0} / {school.max_students ?? '—'}</strong>
              </div>
              <div className="sa-kpi">
                <span className="sa-muted">Teachers Quota</span>
                <strong>{usage.active_teachers ?? 0} / {school.max_teachers ?? 50}</strong>
              </div>
              <div className="sa-kpi">
                <span className="sa-muted">Admins Quota</span>
                <strong>{admins.filter((a) => a.is_active).length} / {school.max_admins ?? 3}</strong>
              </div>
              <div className="sa-kpi">
                <span className="sa-muted">Billing / Pricing</span>
                <strong style={{ fontSize: 18 }}>
                  {school.custom_price_paise !== null && school.custom_price_paise !== undefined
                    ? `${formatInr(school.custom_price_paise)} (Custom)`
                    : formatInr(school.price_paise ?? school.plan_price_paise)}
                </strong>
                <div className="sa-muted">
                  {school.billing_cycle || 'annual'} · Payment: {school.payment_status || 'paid'}
                </div>
              </div>
            </div>

            <div className="sa-muted" style={{ marginBottom: 12 }}>
              Starts: {formatDateTime(school.license_starts_at)} · Ends: {formatDateTime(school.license_ends_at)} · Grace: {formatDateTime(school.grace_ends_at)}
            </div>

            <div className="sa-form">
              <div className="sa-form-row">
                <div className="sa-field">
                  <label htmlFor="sd-plan">Upgrade / Downgrade Plan</label>
                  <select id="sd-plan" value={licForm.planCode} onChange={(e) => setLicForm({ ...licForm, planCode: e.target.value })}>
                    {plans.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.name} ({formatInr(p.price_paise)} / {p.billing_cycle || 'annual'})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sa-field">
                  <label htmlFor="sd-cycle">Billing Cycle</label>
                  <select id="sd-cycle" value={licForm.billingCycle} onChange={(e) => setLicForm({ ...licForm, billingCycle: e.target.value })}>
                    <option value="monthly">Monthly</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="annual">Annual</option>
                    <option value="custom">Custom</option>
                  </select>
                </div>
                <div className="sa-field">
                  <label htmlFor="sd-cprice">Custom Price (INR, optional)</label>
                  <input id="sd-cprice" type="number" min={0} placeholder="Leave blank for plan rate" value={licForm.customPriceInr} onChange={(e) => setLicForm({ ...licForm, customPriceInr: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="sd-payst">Payment Status</label>
                  <select id="sd-payst" value={licForm.paymentStatus} onChange={(e) => setLicForm({ ...licForm, paymentStatus: e.target.value })}>
                    <option value="paid">Paid</option>
                    <option value="pending">Pending</option>
                    <option value="overdue">Overdue</option>
                    <option value="refunded">Refunded</option>
                  </select>
                </div>
              </div>

              <div className="sa-form-row">
                <div className="sa-field">
                  <label htmlFor="sd-max-stu">Student Limit</label>
                  <input id="sd-max-stu" type="number" min={1} value={licForm.maxStudents} onChange={(e) => setLicForm({ ...licForm, maxStudents: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="sd-max-tea">Teacher Limit</label>
                  <input id="sd-max-tea" type="number" min={1} value={licForm.maxTeachers} onChange={(e) => setLicForm({ ...licForm, maxTeachers: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="sd-max-adm">Admin Limit</label>
                  <input id="sd-max-adm" type="number" min={1} value={licForm.maxAdmins} onChange={(e) => setLicForm({ ...licForm, maxAdmins: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="sd-max-sto">Storage Limit (MB)</label>
                  <input id="sd-max-sto" type="number" min={100} value={licForm.maxStorageMb} onChange={(e) => setLicForm({ ...licForm, maxStorageMb: e.target.value })} />
                </div>
              </div>

              <div className="sa-actions">
                <button
                  type="button"
                  className="sa-btn primary"
                  disabled={savingLifecycle}
                  onClick={() =>
                    setLicenseConfirm({
                      kind: 'lifecycle',
                      title: `Apply Plan Change (${licForm.planCode}) to ${school.name}?`,
                      description: 'Upgrades/downgrades plan defaults while preserving historical license snapshots.',
                      defaultReason: `Changed subscription plan to ${licForm.planCode}`,
                      payload: {
                        action: 'upgraded',
                        planCode: licForm.planCode,
                        billingCycle: licForm.billingCycle,
                      },
                    })
                  }
                >
                  Change Plan
                </button>
                <button
                  type="button"
                  className="sa-btn"
                  disabled={savingLifecycle}
                  onClick={() =>
                    setLicenseConfirm({
                      kind: 'lifecycle',
                      title: `Update Seat & Storage Limits for ${school.name}?`,
                      description: 'Enforced immediately in backend seat quota checks on admissions & role assignments.',
                      defaultReason: 'Adjusted school seat/storage limits',
                      payload: {
                        action: 'limits_updated',
                        maxStudents: Number(licForm.maxStudents),
                        maxTeachers: Number(licForm.maxTeachers),
                        maxAdmins: Number(licForm.maxAdmins),
                        maxStorageMb: Number(licForm.maxStorageMb),
                      },
                    })
                  }
                >
                  Update Limits
                </button>
                <button
                  type="button"
                  className="sa-btn"
                  disabled={savingLifecycle}
                  onClick={() =>
                    setLicenseConfirm({
                      kind: 'lifecycle',
                      title: `Save Custom Pricing & Payment Status for ${school.name}?`,
                      description: 'Updates custom negotiated rate, billing cycle, and payment status.',
                      defaultReason: 'Updated custom school pricing / billing status',
                      payload: {
                        action: 'custom_pricing',
                        billingCycle: licForm.billingCycle,
                        customPricePaise:
                          licForm.customPriceInr !== ''
                            ? Math.round(Number(licForm.customPriceInr) * 100)
                            : null,
                        paymentStatus: licForm.paymentStatus,
                      },
                    })
                  }
                >
                  Save Pricing &amp; Payment Status
                </button>
                <button type="button" className="sa-btn" onClick={() => onEditLicense(school)}>
                  Advanced Dates Editor
                </button>
              </div>
            </div>
          </div>

          <div className="sa-subcard">
            <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>
              Five-Layer Module Overrides ({school.name})
            </h3>
            <p className="sa-muted" style={{ margin: '0 0 12px', fontSize: 12.5 }}>
              Hierarchy: Plan → License → School Override → School Roles → User Permissions. Dependency rules are validated by the backend.
            </p>
            <div className="sa-table-wrap">
              <table className="sa-table">
                <thead>
                  <tr>
                    <th>Module</th>
                    <th>Registry Status</th>
                    <th>Effective State</th>
                    <th>Override Action</th>
                  </tr>
                </thead>
                <tbody>
                  {centralModules.map((mod) => {
                    const ov = overrideMap.get(mod.code);
                    const flagVal = school.feature_flags?.[mod.code] ?? school.plan_features?.[mod.code];
                    const effective = ov ? Boolean(ov.is_enabled) : Boolean(flagVal);
                    return (
                      <tr key={mod.code}>
                        <td>
                          <strong>{mod.name}</strong> <span className="sa-mono sa-muted">({mod.code})</span>
                          {mod.depends_on && (
                            <div className="sa-muted">Depends on: {mod.depends_on}</div>
                          )}
                        </td>
                        <td>
                          <span className={`sa-badge ${statusTone(mod.availability_status === 'ga' ? 'active' : 'grace')}`}>
                            {mod.availability_status}
                          </span>
                        </td>
                        <td>
                          <span className={`sa-badge ${effective ? 'ok' : 'danger'}`}>
                            {effective ? 'Enabled' : 'Disabled'}
                          </span>
                          {ov && <span className="sa-muted"> (Override)</span>}
                        </td>
                        <td>
                          <button
                            type="button"
                            className={`sa-btn ${effective ? 'danger' : 'primary'}`}
                            disabled={savingModule}
                            onClick={() =>
                              setLicenseConfirm({
                                kind: 'module',
                                tone: effective ? 'danger' : 'primary',
                                title: `${effective ? 'Disable' : 'Enable'} "${mod.name}" for ${school.name}?`,
                                description: `Applies school-level module override and records audit snapshot.`,
                                defaultReason: `${effective ? 'Disabled' : 'Enabled'} ${mod.code} module override`,
                                moduleCode: mod.code,
                                isEnabled: !effective,
                              })
                            }
                          >
                            {effective ? 'Disable Module' : 'Enable Module'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="sa-subcard">
            <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>Immutable License History</h3>
            <div className="sa-table-wrap">
              <table className="sa-table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Action</th>
                    <th>Plan Transition</th>
                    <th>Actor</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {licenseHistory.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="sa-muted">No license history snapshots recorded yet.</td>
                    </tr>
                  ) : (
                    licenseHistory.map((h) => (
                      <tr key={h.id}>
                        <td className="sa-muted">{formatDateTime(h.created_at)}</td>
                        <td><span className="sa-badge">{h.action}</span></td>
                        <td>
                          {h.previous_plan_name || '—'} → <strong>{h.new_plan_name || '—'}</strong>
                        </td>
                        <td>{h.changed_by_name || 'System'}</td>
                        <td>{h.reason || '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {section === 'admins' && (() => {
        const govAdmins = adminGovernance?.admins || admins;
        const invitations = adminGovernance?.invitations || [];
        const govLogs = adminGovernance?.logs || [];
        const primaryAdminId = adminGovernance?.school?.primary_admin_user_id || school.primary_admin_user_id;
        const activeAdminCount =
          adminGovernance?.activeAdminsCount ?? govAdmins.filter((a) => a.is_active).length;
        const govBusy = savingAdmin || revokingInvite || transferringPrimary || recovering2fa;

        return (
          <div className="sa-stack">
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
                <h2 style={{ margin: '0 0 10px', fontSize: 16 }}>
                  Invite School Admin (48h Single-Use Token)
                </h2>
                <p className="sa-muted" style={{ margin: '0 0 10px', fontSize: 12.5 }}>
                  Super Admins never set or view school admin passwords. Only a SHA-256 token hash is stored; the invited admin creates their own password and mandatory TOTP 2FA on first sign-up.
                </p>
                <form className="sa-form" onSubmit={handleAdminSubmit}>
                  <div className="sa-form-row">
                    <div className="sa-field">
                      <label htmlFor="det-adm-name">Admin Name *</label>
                      <input id="det-adm-name" required value={adminForm.name} onChange={(e) => setAdminForm({ ...adminForm, name: e.target.value })} />
                    </div>
                    <div className="sa-field">
                      <label htmlFor="det-adm-email">Work Email *</label>
                      <input id="det-adm-email" type="email" required value={adminForm.email} onChange={(e) => setAdminForm({ ...adminForm, email: e.target.value })} />
                    </div>
                    <div className="sa-field">
                      <label htmlFor="det-adm-phone">Official Phone</label>
                      <input id="det-adm-phone" value={adminForm.phone} onChange={(e) => setAdminForm({ ...adminForm, phone: e.target.value })} />
                    </div>
                    <div className="sa-field">
                      <label htmlFor="det-adm-desig">Designation</label>
                      <input id="det-adm-desig" value={adminForm.designation} onChange={(e) => setAdminForm({ ...adminForm, designation: e.target.value })} />
                    </div>
                  </div>
                  <label className="sa-check">
                    <input
                      type="checkbox"
                      checked={Boolean(adminForm.isPrimaryAdmin)}
                      onChange={(e) => setAdminForm({ ...adminForm, isPrimaryAdmin: e.target.checked })}
                    />
                    <span>Designate as Primary School Admin upon activation</span>
                  </label>
                  <button type="submit" className="sa-btn primary" disabled={govBusy}>
                    {savingAdmin ? 'Issuing 48h Invite…' : 'Issue 48h Passwordless Invite'}
                  </button>
                </form>

                {issuedInvite?.inviteUrl && (
                  <div className="sa-banner ok" role="status" style={{ marginTop: 12, display: 'grid', gap: 6 }}>
                    <strong>One-Time Invite Link Ready ({issuedInvite.email})</strong>
                    <code className="sa-mono" style={{ wordBreak: 'break-all', fontSize: 12 }}>
                      {issuedInvite.inviteUrl}
                    </code>
                    <div className="sa-actions">
                      <button
                        type="button"
                        className="sa-btn"
                        onClick={() => window.navigator.clipboard?.writeText(issuedInvite.inviteUrl)}
                      >
                        Copy Invite Link
                      </button>
                      <button type="button" className="sa-btn" onClick={() => setIssuedInvite(null)}>
                        Dismiss
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="sa-subcard">
              <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
                <h2 style={{ margin: 0, fontSize: 16 }}>
                  School Administrators ({govAdmins.length}) · Active: {activeAdminCount}
                </h2>
                <div className="sa-actions" style={{ alignItems: 'center' }}>
                  <label htmlFor="gov-rec-method" className="sa-muted" style={{ fontSize: 12 }}>
                    2FA Recovery Verification:
                  </label>
                  <select
                    id="gov-rec-method"
                    value={recoveryMethod}
                    onChange={(e) => setRecoveryMethod(e.target.value)}
                  >
                    <option value="video_kyc_callback">Video KYC + Official Callback</option>
                    <option value="signed_letterhead">Signed Letterhead Authorization</option>
                    <option value="udise_principal_email">Official Principal Email + Phone Match</option>
                  </select>
                  <label className="sa-check" style={{ fontSize: 12 }}>
                    <input
                      type="checkbox"
                      checked={revokePrevSessions}
                      onChange={(e) => setRevokePrevSessions(e.target.checked)}
                    />
                    <span>Revoke old sessions on Primary Transfer</span>
                  </label>
                </div>
              </div>

              {activeAdminCount < 2 && (
                <div className="sa-banner warn" role="status" style={{ marginBottom: 12 }}>
                  Warning: Fewer than 2 active school admins exist ({activeAdminCount}). Invite a backup school administrator to prevent single-point lockout.
                </div>
              )}

              <div className="sa-table-wrap">
                <table className="sa-table">
                  <thead>
                    <tr>
                      <th>Admin</th>
                      <th>Contact</th>
                      <th>Account Status</th>
                      <th>2FA / Onboarding</th>
                      <th>Governance Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {govAdmins.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="sa-muted">
                          {loadingGovernance ? 'Loading admin governance…' : 'No school admins activated yet.'}
                        </td>
                      </tr>
                    ) : (
                      govAdmins.map((a) => {
                        const isPrimary = Number(primaryAdminId) === Number(a.id);
                        return (
                          <tr key={a.id}>
                            <td>
                              <strong>{a.name}</strong>{' '}
                              {isPrimary && <span className="sa-badge ok">Primary</span>}
                            </td>
                            <td>
                              <div>{a.email || a.phone || '—'}</div>
                              {a.phone && a.email && <div className="sa-muted">{a.phone}</div>}
                            </td>
                            <td>
                              <span className={`sa-badge ${a.is_active ? 'ok' : 'danger'}`}>
                                {a.is_active ? 'active' : 'inactive'}
                              </span>
                            </td>
                            <td>
                              <span className={`sa-badge ${a.totp_enabled ? 'ok' : 'warn'}`}>
                                {a.totp_enabled ? 'TOTP Verified' : 'TOTP Setup Pending'}
                              </span>
                              {a.onboarding_status && (
                                <div className="sa-muted" style={{ fontSize: 11.5 }}>{a.onboarding_status}</div>
                              )}
                            </td>
                            <td>
                              <div className="sa-actions">
                                {a.is_active && !isPrimary && (
                                  <button
                                    type="button"
                                    className="sa-btn"
                                    disabled={govBusy}
                                    onClick={() =>
                                      setAdminConfirm({
                                        kind: 'transfer_primary',
                                        admin: a,
                                        title: `Transfer Primary Admin to ${a.name}?`,
                                        description: `Makes ${a.name} (${a.email || a.phone}) the Primary School Admin.${revokePrevSessions ? ' Active sessions of the previous Primary Admin will be revoked immediately.' : ''}`,
                                        tone: 'primary',
                                        defaultReason: 'Authorized primary administrator handover',
                                      })
                                    }
                                  >
                                    Make Primary
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="sa-btn danger"
                                  disabled={govBusy}
                                  onClick={() =>
                                    setAdminConfirm({
                                      kind: 'recover_2fa',
                                      admin: a,
                                      title: `Reset & Recover 2FA for ${a.name}?`,
                                      description: `Resets TOTP 2FA using verification "${recoveryMethod}", revokes active sessions, and forces fresh TOTP enrollment on next login.`,
                                      tone: 'danger',
                                      defaultReason: 'Lost authenticator device verified manually',
                                    })
                                  }
                                >
                                  Recover 2FA
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="sa-two-col">
              <div className="sa-subcard">
                <h2 style={{ margin: '0 0 10px', fontSize: 16 }}>
                  Admin Invitations ({invitations.length})
                </h2>
                <div className="sa-table-wrap">
                  <table className="sa-table">
                    <thead>
                      <tr>
                        <th>Invitee</th>
                        <th>Role</th>
                        <th>Status / Expiry</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {invitations.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="sa-muted">No invitations issued yet.</td>
                        </tr>
                      ) : (
                        invitations.map((inv) => {
                          const invStatus = inv.revoked_at
                            ? 'revoked'
                            : inv.consumed_at
                              ? 'accepted'
                              : new Date(inv.expires_at) <= new Date()
                                ? 'expired'
                                : 'pending';
                          return (
                            <tr key={inv.id}>
                              <td>
                                <strong>{inv.name}</strong>
                                <div className="sa-muted">{inv.email}</div>
                              </td>
                              <td>
                                {inv.designation || 'Admin'}
                                {inv.is_primary_admin && (
                                  <div className="sa-muted">Primary Designate</div>
                                )}
                              </td>
                              <td>
                                <span className={`sa-badge ${statusTone(invStatus)}`}>{invStatus}</span>
                                <div className="sa-muted" style={{ fontSize: 11.5 }}>
                                  Exp: {formatDateTime(inv.expires_at)}
                                </div>
                              </td>
                              <td>
                                {invStatus === 'pending' ? (
                                  <button
                                    type="button"
                                    className="sa-btn danger"
                                    disabled={govBusy}
                                    onClick={() =>
                                      setAdminConfirm({
                                        kind: 'revoke_invite',
                                        invitation: inv,
                                        title: `Revoke invitation for ${inv.email}?`,
                                        description: 'The single-use invite token will stop working immediately.',
                                        tone: 'danger',
                                        defaultReason: 'Invitation superseded or cancelled',
                                      })
                                    }
                                  >
                                    Revoke
                                  </button>
                                ) : (
                                  <span className="sa-muted">—</span>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="sa-subcard">
                <h2 style={{ margin: '0 0 10px', fontSize: 16 }}>
                  2FA Recovery &amp; Primary Transfer Audit ({govLogs.length})
                </h2>
                <div className="sa-table-wrap">
                  <table className="sa-table">
                    <thead>
                      <tr>
                        <th>When</th>
                        <th>Event</th>
                        <th>Verification / Sessions</th>
                        <th>Reason</th>
                      </tr>
                    </thead>
                    <tbody>
                      {govLogs.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="sa-muted">No recovery or transfer events logged yet.</td>
                        </tr>
                      ) : (
                        govLogs.map((log) => (
                          <tr key={log.id}>
                            <td>{formatDateTime(log.created_at)}</td>
                            <td>
                              <span className="sa-mono">{log.event_type}</span>
                              <div className="sa-muted" style={{ fontSize: 11.5 }}>
                                By {log.performed_by_name || 'School Admin'}
                                {log.from_user_name ? ` · From ${log.from_user_name}` : ''}
                                {log.to_user_name ? ` → ${log.to_user_name}` : ''}
                              </div>
                            </td>
                            <td>
                              <div>{log.verification_method || '—'}</div>
                              <div className="sa-muted" style={{ fontSize: 11.5 }}>
                                Revoked sessions: {log.revoked_sessions_count ?? 0}
                              </div>
                            </td>
                            <td>{log.reason || '—'}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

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

      <ConfirmDialog
        open={Boolean(licenseConfirm)}
        title={licenseConfirm?.title || ''}
        description={licenseConfirm?.description || ''}
        confirmLabel="Confirm & Record Audit"
        tone={licenseConfirm?.tone || 'primary'}
        withReason
        reasonLabel="Mandatory Reason (min 3 chars)"
        defaultReason={licenseConfirm?.defaultReason || ''}
        minReasonLength={3}
        onConfirm={confirmLicenseAction}
        onCancel={() => setLicenseConfirm(null)}
      />

      <ConfirmDialog
        open={Boolean(adminConfirm)}
        title={adminConfirm?.title || ''}
        description={adminConfirm?.description || ''}
        confirmLabel="Confirm & Audit Action"
        tone={adminConfirm?.tone || 'primary'}
        withReason
        reasonLabel="Mandatory Audit Reason (min 5 chars)"
        defaultReason={adminConfirm?.defaultReason || ''}
        minReasonLength={5}
        onConfirm={confirmAdminAction}
        onCancel={() => setAdminConfirm(null)}
      />
    </div>
  );
}
