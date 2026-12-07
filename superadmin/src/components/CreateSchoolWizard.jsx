import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Lock, ShieldAlert } from 'lucide-react';
import {
  formatApiError,
  useCompleteApplicationMutation,
  useCreateApplicationMutation,
  useGetApplicationDetailsQuery,
  useGetPlatformAdminsQuery,
  useTransitionVerificationStatusMutation,
  useUpdateApplicationMutation,
} from '../store/platformApi.js';
import {
  compactObject,
  formatDateTime,
  normalizeSlug,
  statusTone,
  toIsoOrUndefined,
  toLocalInputValue,
} from '../utils/formatters.js';
import ConfirmDialog from './ConfirmDialog.jsx';
import VerificationDocumentsSection from './VerificationDocumentsSection.jsx';

const STEP_LABELS = [
  { num: 1, title: 'School Information' },
  { num: 2, title: 'Verification & Documents' },
  { num: 3, title: 'License & Admin Setup' },
];

function buildInitialStep1Form(app) {
  return {
    schoolName: app?.school_name || '',
    schoolCode: app?.school_code || '',
    slug: app?.preferred_slug || normalizeSlug(app?.school_name || ''),
    udiseCode: app?.udise_code || '',
    board: app?.board || 'CBSE',
    affiliationNumber: app?.affiliation_number || '',
    addressLine: app?.address_line || '',
    city: app?.city || '',
    state: app?.state || '',
    pinCode: app?.pin_code || '',
    contactPhone: app?.contact_phone || '',
    contactEmail: app?.contact_email || '',
    contactName: app?.contact_name || '',
    contactDesignation: app?.contact_designation || 'Principal / Authorized Signatory',
    registrationType: app?.registration_type || 'trust',
    registrationName: app?.registration_name || '',
    registrationNumber: app?.registration_number || '',
    panNumber: app?.pan_number || '',
    studentCountEstimate: app?.student_count_estimate ?? 500,
    estimatedTeachers: app?.estimated_teachers ?? 30,
    gstin: app?.gstin || '',
    websiteUrl: app?.website_url || '',
    preferredDomain: app?.preferred_domain || '',
    secondaryContactName: app?.secondary_contact_name || '',
    secondaryContactEmail: app?.secondary_contact_email || '',
    secondaryContactPhone: app?.secondary_contact_phone || '',
    assignedReviewerId: app?.assigned_reviewer_id ? String(app.assigned_reviewer_id) : '',
  };
}

function buildInitialStep2Contacts(app) {
  return {
    authorizedPersonName: app?.authorized_person_name || app?.contact_name || '',
    authorizedPersonDesignation:
      app?.authorized_person_designation || app?.contact_designation || 'Principal / Director',
    authorizedPersonPhone: app?.authorized_person_phone || app?.contact_phone || '',
    authorizedPersonEmail: app?.authorized_person_email || app?.contact_email || '',
    billingContactName: app?.billing_contact_name || app?.contact_name || '',
    billingContactEmail: app?.billing_contact_email || app?.contact_email || '',
    billingContactPhone: app?.billing_contact_phone || app?.contact_phone || '',
    assignedReviewerId: app?.assigned_reviewer_id ? String(app.assigned_reviewer_id) : '',
  };
}

function buildDefaultStep3Form(app, plans) {
  const defaultPlan = plans[0] || {};
  const now = new Date();
  const nextYear = new Date(now.getTime() + 365 * 86400000);
  const autoCode =
    app?.school_code ||
    normalizeSlug(app?.school_name || 'SCHOOL')
      .toUpperCase()
      .replace(/-/g, '')
      .slice(0, 12);

  return {
    schoolCode: autoCode,
    slug: app?.preferred_slug || normalizeSlug(app?.school_name || autoCode),
    customDomain: app?.preferred_domain || '',
    planCode: defaultPlan.code || 'starter',
    startsAt: toLocalInputValue(now.toISOString()),
    endsAt: toLocalInputValue(nextYear.toISOString()),
    maxStudents: defaultPlan.default_max_students || 500,
    maxTeachers: 40,
    maxAdmins: 3,
    maxStorageMb: defaultPlan.default_max_storage_mb || 5120,
    featureFlags: { ...(defaultPlan.features || {}) },
    billingCycle: 'annual',
    priceInr: '19999',
    customPriceInr: '',
    paymentStatus: 'pending',
    adminName: app?.authorized_person_name || app?.contact_name || '',
    adminEmail: app?.authorized_person_email || app?.contact_email || '',
    adminPhone: app?.authorized_person_phone || app?.contact_phone || '',
    adminDesignation:
      app?.authorized_person_designation || app?.contact_designation || 'Principal / School Admin',
    reason: 'Verified onboarding and agreement sign-off completed',
  };
}

export default function CreateSchoolWizard({
  plans = [],
  initialInquiryId = null,
  onClose,
  onCompleted,
}) {
  const [inquiryId, setInquiryId] = useState(initialInquiryId);
  const [step, setStep] = useState(initialInquiryId ? 2 : 1);
  const [banner, setBanner] = useState(null);
  const [statusConfirm, setStatusConfirm] = useState(null);
  const [provisionedResult, setProvisionedResult] = useState(null);

  const { data: platformAdmins = [] } = useGetPlatformAdminsQuery();
  const {
    data: details,
    isFetching: loadingApp,
    error: appError,
  } = useGetApplicationDetailsQuery(inquiryId, { skip: !inquiryId });

  const [createApplication, { isLoading: creating }] = useCreateApplicationMutation();
  const [updateApplication, { isLoading: updating }] = useUpdateApplicationMutation();
  const [transitionStatus, { isLoading: transitioning }] =
    useTransitionVerificationStatusMutation();
  const [completeApplication, { isLoading: completing }] = useCompleteApplicationMutation();

  const application = details?.application || null;
  const checks = details?.verificationChecks || [];
  const documents = details?.documents || [];
  const history = details?.applicationHistory || [];
  const readiness = details?.readiness || {
    canApproveVerified: false,
    canSignAgreement: false,
    missingForVerified: [],
    missingForAgreementSigned: [],
  };

  const [step1Form, setStep1Form] = useState(() => buildInitialStep1Form(null));
  const [step2Form, setStep2Form] = useState(() => buildInitialStep2Contacts(null));
  const [step3Form, setStep3Form] = useState(() => buildDefaultStep3Form(null, plans));

  useEffect(() => {
    if (application) {
      setStep1Form(buildInitialStep1Form(application));
      setStep2Form(buildInitialStep2Contacts(application));
      setStep3Form(buildDefaultStep3Form(application, plans));
    }
  }, [application, plans]);

  const busy = creating || updating || transitioning || completing || loadingApp;
  const step3Unlocked = application?.verification_status === 'agreement_signed';
  const alreadyActive = application?.verification_status === 'active' || application?.status === 'provisioned';

  async function handleSaveStep1(event) {
    event.preventDefault();
    setBanner(null);
    try {
      const payload = compactObject({
        ...step1Form,
        slug: normalizeSlug(step1Form.slug || step1Form.schoolCode),
        studentCountEstimate: Number(step1Form.studentCountEstimate),
        estimatedTeachers: Number(step1Form.estimatedTeachers),
        assignedReviewerId: step1Form.assignedReviewerId
          ? Number(step1Form.assignedReviewerId)
          : undefined,
      });

      if (!inquiryId) {
        const created = await createApplication(payload).unwrap();
        setInquiryId(created.application.id);
        setStep(2);
        setBanner({
          type: 'ok',
          text: `Application ${created.application.reference_code} saved. Complete verification & upload private documents in Step 2.`,
        });
      } else {
        await updateApplication({
          inquiryId,
          ...payload,
          preferredSlug: payload.slug,
          reason: 'Updated Step 1 school information',
        }).unwrap();
        setStep(2);
        setBanner({ type: 'ok', text: 'Updated Step 1 school information.' });
      }
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  async function handleSaveStep2Contacts(event) {
    event.preventDefault();
    if (!inquiryId) return;
    setBanner(null);
    try {
      await updateApplication({
        inquiryId,
        ...step2Form,
        assignedReviewerId: step2Form.assignedReviewerId
          ? Number(step2Form.assignedReviewerId)
          : null,
        reason: 'Updated authorized signatory and billing contact details',
      }).unwrap();
      setBanner({ type: 'ok', text: 'Saved Authorized Person, Billing Contact, and Reviewer.' });
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  async function runStatusTransition(nextStatus, reason = null) {
    if (!inquiryId) return;
    setBanner(null);
    try {
      await transitionStatus({
        inquiryId,
        verificationStatus: nextStatus,
        reason,
        notes: reason,
      }).unwrap();
      setBanner({
        type: 'ok',
        text: `Application verification status updated to "${nextStatus}".`,
      });
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  async function handleCompleteStep3(event) {
    event.preventDefault();
    if (!inquiryId || !step3Unlocked) return;
    setBanner(null);
    try {
      const result = await completeApplication({
        inquiryId,
        ...compactObject({
          schoolCode: step3Form.schoolCode,
          slug: normalizeSlug(step3Form.slug || step3Form.schoolCode),
          customDomain: step3Form.customDomain,
          planCode: step3Form.planCode,
          startsAt: toIsoOrUndefined(step3Form.startsAt),
          endsAt: toIsoOrUndefined(step3Form.endsAt),
          maxStudents: Number(step3Form.maxStudents),
          maxTeachers: Number(step3Form.maxTeachers),
          maxAdmins: Number(step3Form.maxAdmins),
          maxStorageMb: Number(step3Form.maxStorageMb),
          featureFlags: step3Form.featureFlags,
          billingCycle: step3Form.billingCycle,
          pricePaise: step3Form.priceInr !== '' ? Math.round(Number(step3Form.priceInr) * 100) : undefined,
          customPricePaise:
            step3Form.customPriceInr !== ''
              ? Math.round(Number(step3Form.customPriceInr) * 100)
              : null,
          paymentStatus: step3Form.paymentStatus,
          adminName: step3Form.adminName,
          adminEmail: step3Form.adminEmail,
          adminPhone: step3Form.adminPhone,
          adminDesignation: step3Form.adminDesignation,
          reason: step3Form.reason,
        }),
      }).unwrap();

      setProvisionedResult(result);
      setBanner({
        type: 'ok',
        text: `Provisioned "${result.school.name}" (${result.school.code}) with verified license & 48h passwordless admin invitation.`,
      });
    } catch (err) {
      setBanner({ type: 'error', text: formatApiError(err) });
    }
  }

  function handlePlanSelection(planCode) {
    const plan = plans.find((p) => p.code === planCode);
    setStep3Form((prev) => ({
      ...prev,
      planCode,
      maxStudents: plan?.default_max_students || prev.maxStudents,
      maxStorageMb: plan?.default_max_storage_mb || prev.maxStorageMb,
      featureFlags: { ...(plan?.features || {}) },
    }));
  }

  const displayBanner = banner || (appError ? { type: 'error', text: formatApiError(appError) } : null);

  return (
    <section aria-label="3-Step School Onboarding and Verification Wizard" className="sa-stack">
      <div className="sa-card">
        <div className="sa-actions" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
          <div className="sa-actions">
            <button type="button" className="sa-btn" onClick={onClose}>
              <ArrowLeft size={15} aria-hidden="true" />
              Back
            </button>
            <div>
              <h1 style={{ margin: 0, fontSize: 20 }}>
                {application
                  ? `${application.school_name} (${application.reference_code})`
                  : 'Create & Verify New School (3-Step Wizard)'}
              </h1>
              <p className="sa-muted" style={{ margin: '3px 0 0' }}>
                Verification &amp; private agreement sign-off are mandatory before license creation.
              </p>
            </div>
          </div>

          {application && (
            <div className="sa-actions">
              <span className={`sa-badge ${statusTone(application.verification_status)}`}>
                Status: {application.verification_status}
              </span>
              <span className={`sa-badge ${statusTone(application.document_status)}`}>
                Docs: {application.document_status}
              </span>
            </div>
          )}
        </div>

        <div className="sa-subnav" role="tablist" aria-label="Onboarding wizard steps">
          {STEP_LABELS.map((item) => {
            const locked =
              (item.num > 1 && !inquiryId) ||
              (item.num === 3 && !step3Unlocked && !alreadyActive);
            return (
              <button
                key={item.num}
                type="button"
                role="tab"
                aria-selected={step === item.num}
                disabled={locked}
                className={`sa-subtab ${step === item.num ? 'active' : ''}`}
                onClick={() => setStep(item.num)}
              >
                {locked && <Lock size={13} aria-hidden="true" />}
                Step {item.num}: {item.title}
              </button>
            );
          })}
        </div>

        {displayBanner && (
          <div className={`sa-banner ${displayBanner.type}`} role="status" aria-live="polite" style={{ marginTop: 12 }}>
            {displayBanner.text}
          </div>
        )}
      </div>

      {step === 1 && (
        <form className="sa-card sa-form" onSubmit={handleSaveStep1}>
          <h2 style={{ margin: 0, fontSize: 18 }}>Step 1: Legal School Information</h2>
          <div className="sa-form-row">
            <div className="sa-field">
              <label htmlFor="wiz-name">Full Legal School Name *</label>
              <input id="wiz-name" required value={step1Form.schoolName} onChange={(e) => setStep1Form({ ...step1Form, schoolName: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="wiz-code">Unique School Code *</label>
              <input id="wiz-code" required placeholder="DPS-PATNA" value={step1Form.schoolCode} onChange={(e) => setStep1Form({ ...step1Form, schoolCode: e.target.value.toUpperCase() })} />
            </div>
            <div className="sa-field">
              <label htmlFor="wiz-slug">Subdomain Slug</label>
              <input id="wiz-slug" placeholder="dps-patna" value={step1Form.slug} onChange={(e) => setStep1Form({ ...step1Form, slug: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="wiz-udise">UDISE+ Code (if applicable)</label>
              <input id="wiz-udise" placeholder="10280100101" value={step1Form.udiseCode} onChange={(e) => setStep1Form({ ...step1Form, udiseCode: e.target.value })} />
            </div>
          </div>

          <div className="sa-form-row">
            <div className="sa-field">
              <label htmlFor="wiz-board">Board *</label>
              <input id="wiz-board" required value={step1Form.board} onChange={(e) => setStep1Form({ ...step1Form, board: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="wiz-affil">Affiliation Number (if applicable)</label>
              <input id="wiz-affil" value={step1Form.affiliationNumber} onChange={(e) => setStep1Form({ ...step1Form, affiliationNumber: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="wiz-phone">Official Phone *</label>
              <input id="wiz-phone" required value={step1Form.contactPhone} onChange={(e) => setStep1Form({ ...step1Form, contactPhone: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="wiz-email">Official Email *</label>
              <input id="wiz-email" type="email" required value={step1Form.contactEmail} onChange={(e) => setStep1Form({ ...step1Form, contactEmail: e.target.value })} />
            </div>
          </div>

          <div className="sa-form-row">
            <div className="sa-field">
              <label htmlFor="wiz-addr">Full Address *</label>
              <input id="wiz-addr" required value={step1Form.addressLine} onChange={(e) => setStep1Form({ ...step1Form, addressLine: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="wiz-city">City *</label>
              <input id="wiz-city" required value={step1Form.city} onChange={(e) => setStep1Form({ ...step1Form, city: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="wiz-state">State *</label>
              <input id="wiz-state" required value={step1Form.state} onChange={(e) => setStep1Form({ ...step1Form, state: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="wiz-pin">PIN Code *</label>
              <input id="wiz-pin" required value={step1Form.pinCode} onChange={(e) => setStep1Form({ ...step1Form, pinCode: e.target.value })} />
            </div>
          </div>

          <div className="sa-form-row">
            <div className="sa-field">
              <label htmlFor="wiz-reg-type">Registration Type *</label>
              <select id="wiz-reg-type" value={step1Form.registrationType} onChange={(e) => setStep1Form({ ...step1Form, registrationType: e.target.value })}>
                <option value="trust">Trust</option>
                <option value="society">Society</option>
                <option value="company">Company (Section 8 / Pvt Ltd)</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div className="sa-field">
              <label htmlFor="wiz-reg-name">Registration Name *</label>
              <input id="wiz-reg-name" required value={step1Form.registrationName} onChange={(e) => setStep1Form({ ...step1Form, registrationName: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="wiz-reg-num">Registration Number *</label>
              <input id="wiz-reg-num" required value={step1Form.registrationNumber} onChange={(e) => setStep1Form({ ...step1Form, registrationNumber: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="wiz-pan">School / Trust PAN (if applicable)</label>
              <input id="wiz-pan" value={step1Form.panNumber} onChange={(e) => setStep1Form({ ...step1Form, panNumber: e.target.value.toUpperCase() })} />
            </div>
          </div>

          <div className="sa-form-row">
            <div className="sa-field">
              <label htmlFor="wiz-est-s">Estimated Students *</label>
              <input id="wiz-est-s" type="number" min={1} required value={step1Form.studentCountEstimate} onChange={(e) => setStep1Form({ ...step1Form, studentCountEstimate: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="wiz-est-t">Estimated Teachers *</label>
              <input id="wiz-est-t" type="number" min={1} required value={step1Form.estimatedTeachers} onChange={(e) => setStep1Form({ ...step1Form, estimatedTeachers: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="wiz-gstin">GSTIN (optional)</label>
              <input id="wiz-gstin" value={step1Form.gstin} onChange={(e) => setStep1Form({ ...step1Form, gstin: e.target.value.toUpperCase() })} />
            </div>
            <div className="sa-field">
              <label htmlFor="wiz-web">Website (optional)</label>
              <input id="wiz-web" placeholder="https://school.edu.in" value={step1Form.websiteUrl} onChange={(e) => setStep1Form({ ...step1Form, websiteUrl: e.target.value })} />
            </div>
          </div>

          <div className="sa-form-row">
            <div className="sa-field">
              <label htmlFor="wiz-domain">Custom Domain (optional)</label>
              <input id="wiz-domain" placeholder="erp.school.edu.in" value={step1Form.preferredDomain} onChange={(e) => setStep1Form({ ...step1Form, preferredDomain: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="wiz-sec-name">Secondary Contact Name (optional)</label>
              <input id="wiz-sec-name" value={step1Form.secondaryContactName} onChange={(e) => setStep1Form({ ...step1Form, secondaryContactName: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="wiz-sec-email">Secondary Contact Email (optional)</label>
              <input id="wiz-sec-email" type="email" value={step1Form.secondaryContactEmail} onChange={(e) => setStep1Form({ ...step1Form, secondaryContactEmail: e.target.value })} />
            </div>
            <div className="sa-field">
              <label htmlFor="wiz-sec-phone">Secondary Contact Phone (optional)</label>
              <input id="wiz-sec-phone" value={step1Form.secondaryContactPhone} onChange={(e) => setStep1Form({ ...step1Form, secondaryContactPhone: e.target.value })} />
            </div>
          </div>

          <div className="sa-actions">
            <button type="submit" className="sa-btn primary" disabled={busy}>
              {inquiryId ? 'Save & Continue to Step 2' : 'Create Application & Continue'}
            </button>
          </div>
        </form>
      )}

      {step === 2 && inquiryId && (
        <div className="sa-stack">
          <form className="sa-card sa-form" onSubmit={handleSaveStep2Contacts}>
            <div className="sa-actions" style={{ justifyContent: 'space-between' }}>
              <h2 style={{ margin: 0, fontSize: 18 }}>
                Step 2: Authorized Signatory, Billing Contact &amp; Reviewer
              </h2>
              <button type="submit" className="sa-btn primary" disabled={busy}>
                Save Contact Details
              </button>
            </div>
            <div className="sa-form-row">
              <div className="sa-field">
                <label htmlFor="auth-name">Authorized Person Name</label>
                <input id="auth-name" value={step2Form.authorizedPersonName} onChange={(e) => setStep2Form({ ...step2Form, authorizedPersonName: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="auth-desig">Designation</label>
                <input id="auth-desig" value={step2Form.authorizedPersonDesignation} onChange={(e) => setStep2Form({ ...step2Form, authorizedPersonDesignation: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="auth-phone">Official Phone</label>
                <input id="auth-phone" value={step2Form.authorizedPersonPhone} onChange={(e) => setStep2Form({ ...step2Form, authorizedPersonPhone: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="auth-email">Official Email</label>
                <input id="auth-email" type="email" value={step2Form.authorizedPersonEmail} onChange={(e) => setStep2Form({ ...step2Form, authorizedPersonEmail: e.target.value })} />
              </div>
            </div>
            <div className="sa-form-row">
              <div className="sa-field">
                <label htmlFor="bill-name">Billing Contact Name</label>
                <input id="bill-name" value={step2Form.billingContactName} onChange={(e) => setStep2Form({ ...step2Form, billingContactName: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="bill-email">Billing Contact Email</label>
                <input id="bill-email" type="email" value={step2Form.billingContactEmail} onChange={(e) => setStep2Form({ ...step2Form, billingContactEmail: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="bill-phone">Billing Contact Phone</label>
                <input id="bill-phone" value={step2Form.billingContactPhone} onChange={(e) => setStep2Form({ ...step2Form, billingContactPhone: e.target.value })} />
              </div>
              <div className="sa-field">
                <label htmlFor="rev-assign">Assigned Reviewer</label>
                <select id="rev-assign" value={step2Form.assignedReviewerId} onChange={(e) => setStep2Form({ ...step2Form, assignedReviewerId: e.target.value })}>
                  <option value="">Unassigned</option>
                  {platformAdmins.map((pa) => (
                    <option key={pa.id} value={String(pa.id)}>
                      {pa.name} ({pa.email})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </form>

          <div className="sa-card">
            <VerificationDocumentsSection
              mode="application"
              entityId={inquiryId}
              verificationChecks={checks}
              documents={documents}
              sectionMode="all"
              onStatusBanner={setBanner}
            />
          </div>

          <div className="sa-card sa-stack">
            <div className="sa-actions" style={{ justifyContent: 'space-between' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 17 }}>Verification Approval Gate</h3>
                <p className="sa-muted" style={{ margin: '4px 0 0' }}>
                  Current state: <strong>{application?.verification_status}</strong> · Workflow: lead → verifying → verified → agreement_signed → active
                </p>
              </div>
              <div className="sa-actions">
                <button
                  type="button"
                  className="sa-btn primary"
                  disabled={busy || alreadyActive || !readiness.canApproveVerified}
                  onClick={() => runStatusTransition('verified')}
                >
                  <CheckCircle2 size={14} aria-hidden="true" />
                  Approve Verification
                </button>
                <button
                  type="button"
                  className="sa-btn primary"
                  disabled={busy || alreadyActive || !readiness.canSignAgreement}
                  onClick={() => runStatusTransition('agreement_signed')}
                >
                  <CheckCircle2 size={14} aria-hidden="true" />
                  Complete Agreement Sign-off
                </button>
                <button
                  type="button"
                  className="sa-btn danger"
                  disabled={busy || alreadyActive}
                  onClick={() =>
                    setStatusConfirm({
                      status: 'rejected',
                      title: `Reject Application ${application?.reference_code}`,
                      description: 'Enter mandatory rejection reason recorded in application history.',
                    })
                  }
                >
                  <ShieldAlert size={14} aria-hidden="true" />
                  Reject
                </button>
                <button
                  type="button"
                  className="sa-btn danger"
                  disabled={busy}
                  onClick={() =>
                    setStatusConfirm({
                      status: 'suspended',
                      title: `Suspend Application ${application?.reference_code}`,
                      description: 'Enter suspension reason recorded in application audit log.',
                    })
                  }
                >
                  Suspend
                </button>
              </div>
            </div>

            {!readiness.canSignAgreement && !alreadyActive && (
              <div className="sa-banner warn">
                <strong>Remaining blockers before Agreement Sign-off &amp; Step 3:</strong>
                <ul style={{ margin: '6px 0 0 18px', padding: 0 }}>
                  {readiness.missingForAgreementSigned.map((msg) => (
                    <li key={msg}>{msg}</li>
                  ))}
                </ul>
              </div>
            )}

            {application?.rejection_reason && (
              <div className="sa-banner error">
                <strong>Rejection / Suspension Reason:</strong> {application.rejection_reason}
              </div>
            )}

            <div className="sa-actions" style={{ justifyContent: 'space-between' }}>
              <span className="sa-muted">
                {step3Unlocked
                  ? 'Verification and agreement sign-off complete. Step 3 is unlocked.'
                  : 'Step 3 unlocks automatically after Agreement Sign-off is completed.'}
              </span>
              <button
                type="button"
                className="sa-btn primary"
                disabled={!step3Unlocked || alreadyActive}
                onClick={() => setStep(3)}
              >
                Continue to Step 3: License &amp; Admin Setup
              </button>
            </div>
          </div>

          <div className="sa-card">
            <h3 style={{ margin: '0 0 10px', fontSize: 16 }}>Application Verification History</h3>
            <div className="sa-table-wrap">
              <table className="sa-table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Transition</th>
                    <th>Actor</th>
                    <th>Reason / Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {history.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="sa-muted">No status transitions recorded yet.</td>
                    </tr>
                  ) : (
                    history.map((h) => (
                      <tr key={h.id}>
                        <td className="sa-muted">{formatDateTime(h.created_at)}</td>
                        <td>
                          {h.from_status || 'init'} → <strong>{h.to_status}</strong>
                        </td>
                        <td>{h.changed_by_name || 'Platform Admin'}</td>
                        <td>{h.reason || h.notes || '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {step === 3 && inquiryId && (
        <form className="sa-card sa-form" onSubmit={handleCompleteStep3}>
          <h2 style={{ margin: 0, fontSize: 18 }}>
            Step 3: License &amp; Verified School Admin Setup (Passwordless)
          </h2>
          {!step3Unlocked && !alreadyActive ? (
            <div className="sa-banner error">
              Step 3 is blocked until verification checks and agreement sign-off are completed in Step 2.
            </div>
          ) : (
            <>
              <p className="sa-muted" style={{ margin: 0 }}>
                No password field is provided here. Verified school admins activate their own credentials &amp; TOTP 2FA via secure invitation.
              </p>

              <div className="sa-form-row">
                <div className="sa-field">
                  <label htmlFor="s3-code">School Code</label>
                  <input id="s3-code" required value={step3Form.schoolCode} onChange={(e) => setStep3Form({ ...step3Form, schoolCode: e.target.value.toUpperCase() })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="s3-slug">Subdomain Slug</label>
                  <input id="s3-slug" required value={step3Form.slug} onChange={(e) => setStep3Form({ ...step3Form, slug: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="s3-plan">Subscription Plan</label>
                  <select id="s3-plan" value={step3Form.planCode} onChange={(e) => handlePlanSelection(e.target.value)}>
                    {plans.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.name} ({p.default_max_students} students)
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sa-field">
                  <label htmlFor="s3-cycle">Billing Cycle</label>
                  <select id="s3-cycle" value={step3Form.billingCycle} onChange={(e) => setStep3Form({ ...step3Form, billingCycle: e.target.value })}>
                    <option value="annual">Annual</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="monthly">Monthly</option>
                    <option value="custom">Custom</option>
                  </select>
                </div>
              </div>

              <div className="sa-form-row">
                <div className="sa-field">
                  <label htmlFor="s3-start">License Start Date &amp; Time</label>
                  <input id="s3-start" type="datetime-local" required value={step3Form.startsAt} onChange={(e) => setStep3Form({ ...step3Form, startsAt: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="s3-end">License End Date &amp; Time</label>
                  <input id="s3-end" type="datetime-local" required value={step3Form.endsAt} onChange={(e) => setStep3Form({ ...step3Form, endsAt: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="s3-price">Standard Price (INR)</label>
                  <input id="s3-price" type="number" min={0} value={step3Form.priceInr} onChange={(e) => setStep3Form({ ...step3Form, priceInr: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="s3-custom-price">Custom Pricing (INR, optional)</label>
                  <input id="s3-custom-price" type="number" min={0} value={step3Form.customPriceInr} onChange={(e) => setStep3Form({ ...step3Form, customPriceInr: e.target.value })} />
                </div>
              </div>

              <div className="sa-form-row">
                <div className="sa-field">
                  <label htmlFor="s3-students">Max Students</label>
                  <input id="s3-students" type="number" min={1} required value={step3Form.maxStudents} onChange={(e) => setStep3Form({ ...step3Form, maxStudents: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="s3-teachers">Max Teachers</label>
                  <input id="s3-teachers" type="number" min={1} required value={step3Form.maxTeachers} onChange={(e) => setStep3Form({ ...step3Form, maxTeachers: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="s3-admins">Max Admins</label>
                  <input id="s3-admins" type="number" min={1} required value={step3Form.maxAdmins} onChange={(e) => setStep3Form({ ...step3Form, maxAdmins: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="s3-storage">Storage Limit (MB)</label>
                  <input id="s3-storage" type="number" min={100} required value={step3Form.maxStorageMb} onChange={(e) => setStep3Form({ ...step3Form, maxStorageMb: e.target.value })} />
                </div>
              </div>

              <div className="sa-form-row">
                <div className="sa-field">
                  <label htmlFor="s3-pay-status">Payment Status</label>
                  <select id="s3-pay-status" value={step3Form.paymentStatus} onChange={(e) => setStep3Form({ ...step3Form, paymentStatus: e.target.value })}>
                    <option value="paid">Paid</option>
                    <option value="pending">Pending</option>
                    <option value="overdue">Overdue</option>
                  </select>
                </div>
                <div className="sa-field">
                  <label htmlFor="s3-aname">Verified School Admin Name *</label>
                  <input id="s3-aname" required value={step3Form.adminName} onChange={(e) => setStep3Form({ ...step3Form, adminName: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="s3-aemail">Verified School Admin Email *</label>
                  <input id="s3-aemail" type="email" required value={step3Form.adminEmail} onChange={(e) => setStep3Form({ ...step3Form, adminEmail: e.target.value })} />
                </div>
                <div className="sa-field">
                  <label htmlFor="s3-adesig">Admin Designation *</label>
                  <input id="s3-adesig" required value={step3Form.adminDesignation} onChange={(e) => setStep3Form({ ...step3Form, adminDesignation: e.target.value })} />
                </div>
              </div>

              <div className="sa-subcard">
                <strong style={{ fontSize: 13.5 }}>Enabled Modules</strong>
                <div className="sa-actions" style={{ marginTop: 8 }}>
                  {Object.keys(step3Form.featureFlags || {}).map((key) => (
                    <label key={key} className="sa-chip" style={{ cursor: 'pointer', gap: 6 }}>
                      <input
                        type="checkbox"
                        checked={Boolean(step3Form.featureFlags[key])}
                        onChange={(e) =>
                          setStep3Form((prev) => ({
                            ...prev,
                            featureFlags: { ...prev.featureFlags, [key]: e.target.checked },
                          }))
                        }
                      />
                      {key}
                    </label>
                  ))}
                </div>
              </div>

              <div className="sa-actions">
                <button type="submit" className="sa-btn primary" disabled={busy || alreadyActive || Boolean(provisionedResult)}>
                  Provision Verified School &amp; License
                </button>
              </div>
              {provisionedResult?.inviteToken && (
                <div className="sa-subcard" role="status" style={{ display: 'grid', gap: 8 }}>
                  <strong>One-Time 48h School Admin Invitation Issued</strong>
                  <p className="sa-muted" style={{ margin: 0, fontSize: 13 }}>
                    Copy this single-use onboarding link and deliver it to {provisionedResult.invitation?.email}. The admin will set their own password and mandatory TOTP 2FA on first activation.
                  </p>
                  {(() => {
                    const baseWebUrl = import.meta.env.VITE_SCHOOL_WEB_URL || window.location.origin;
                    const inviteUrl = `${baseWebUrl.replace(/\/$/, '')}/admin-invite/${provisionedResult.inviteToken}`;
                    return (
                      <div className="sa-actions" style={{ alignItems: 'center' }}>
                        <code className="sa-mono" style={{ wordBreak: 'break-all', fontSize: 12 }}>
                          {inviteUrl}
                        </code>
                        <button
                          type="button"
                          className="sa-btn"
                          onClick={() => window.navigator.clipboard?.writeText(inviteUrl)}
                        >
                          Copy Link
                        </button>
                        {onCompleted && (
                          <button
                            type="button"
                            className="sa-btn primary"
                            onClick={() => onCompleted(provisionedResult.school.id)}
                          >
                            Open School Profile
                          </button>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}
            </>
          )}
        </form>
      )}

      <ConfirmDialog
        open={Boolean(statusConfirm)}
        title={statusConfirm?.title || ''}
        description={statusConfirm?.description || ''}
        confirmLabel={statusConfirm?.status === 'rejected' ? 'Reject Application' : 'Suspend Application'}
        tone="danger"
        withReason
        minReasonLength={5}
        reasonLabel="Mandatory Reason"
        onCancel={() => setStatusConfirm(null)}
        onConfirm={(reason) => {
          const next = statusConfirm.status;
          setStatusConfirm(null);
          runStatusTransition(next, reason);
        }}
      />
    </section>
  );
}
