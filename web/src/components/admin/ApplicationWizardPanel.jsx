import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileCheck,
  KeyRound,
  ShieldAlert,
  Upload,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { adminErpApi } from '../../api/adminErpApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import CloudinaryUploadField from './CloudinaryUploadField.jsx';
import { StatusPill } from './AdminUiPrimitives.jsx';

const API_ORIGIN = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/api\/v1\/?$/, '');
const resolveSignedUrl = (url) => {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  return `${API_ORIGIN}${url.startsWith('/') ? '' : '/'}${url}`;
};

const STEPS = [
  [1, '1. Student'],
  [2, '2. Parent & OTP'],
  [3, '3. Previous School'],
  [4, '4. Docs & Verify'],
  [5, '5. Review & Approve'],
];

const APPROVAL_ITEMS = [
  ['detailsComplete', 'Student & parent details complete'],
  ['ageEligibility', 'Age eligibility verified'],
  ['guardianDetails', 'Guardian & emergency contact verified'],
  ['requiredDocsVerified', 'Required documents received & verified'],
  ['previousRecordTcVerified', 'Previous academic record & TC reviewed (non-blocking if pending)'],
  ['boardEligibility', 'Board eligibility confirmed (incl. CBSE Cl.10 checks if applicable)'],
  ['conditionalCertificates', 'Conditional / age-declaration / relocation certificates noted'],
  ['approvalRecorded', 'Admission approval authority recorded'],
];

const DEFAULT_FORM = {
  applicantName: '',
  dob: '2014-05-10',
  gender: 'other',
  bloodGroup: '',
  nationality: 'Indian',
  academicYearId: '',
  classId: '',
  sectionId: '',
  board: 'CBSE',
  admissionType: 'fresh',
  contactPhone: '',
  contactEmail: '',
  parentName: '',
  fatherName: '',
  motherName: '',
  guardianName: '',
  fatherPhone: '',
  motherPhone: '',
  occupation: '',
  emergencyContact: '',
  parentRelationship: 'guardian',
  address: '',
  previousSchool: '',
  previousBoard: '',
  previousClass: '',
  lastSession: '',
  previousResult: '',
  tcNumber: '',
  tcDate: '',
  transferReason: '',
  ageDeclarationConfirmed: false,
  ageDeclarationReason: '',
  accuracyConfirmed: false,
  declarationAccepted: false,
  cbseClass10Checks: {
    class9Passed: false,
    regularCourseCompleted: false,
    previousSchoolRecognised: false,
    cbseApprovalNoted: false,
  },
  photoPublicId: '',
  photoUrl: '',
  enableStudentLogin: false,
  studentEmail: '',
  studentPhone: '',
};

export default function ApplicationWizardPanel({
  schoolId,
  applicationId = null,
  years = [],
  classes = [],
  sections = [],
  onClose,
  onSaved,
}) {
  const { pushToast } = useToast();
  const [activeAppId, setActiveAppId] = useState(applicationId);
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(Boolean(applicationId));
  const [saving, setSaving] = useState(false);

  const [detail, setDetail] = useState(null);
  const [form, setForm] = useState(DEFAULT_FORM);
  const [otpInput, setOtpInput] = useState('');
  const [devOtpHint, setDevOtpHint] = useState('');
  const [uploadingDocCode, setUploadingDocCode] = useState('');
  const [docVerifyDraft, setDocVerifyDraft] = useState({});
  const [rejectReason, setRejectReason] = useState('');
  const [admitResult, setAdmitResult] = useState(null);
  const [approvalChecklist, setApprovalChecklist] = useState(() =>
    Object.fromEntries(APPROVAL_ITEMS.map(([k]) => [k, false]))
  );

  const filteredSections = useMemo(() => {
    const cid = Number(form.classId || 0);
    return cid ? sections.filter((s) => Number(s.class_id) === cid) : sections;
  }, [sections, form.classId]);

  async function loadApplication(id) {
    if (!id) {
      setDetail(null);
      setForm({
        ...DEFAULT_FORM,
        academicYearId: String(years.find((y) => y.is_current)?.id || years[0]?.id || ''),
      });
      setStep(1);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await adminErpApi.getApplicationDetail(schoolId, id);
      const data = res?.data;
      setDetail(data);
      const app = data?.application;
      if (app) {
        const p = app.payload || {};
        setForm({
          applicantName: app.applicant_name || '',
          dob: p.dob || '2014-05-10',
          gender: p.gender || 'other',
          bloodGroup: p.bloodGroup || '',
          nationality: p.nationality || 'Indian',
          academicYearId: String(app.academic_year_id || p.academicYearId || ''),
          classId: String(app.class_id || p.classId || ''),
          sectionId: String(app.section_id || p.sectionId || ''),
          board: app.board || p.board || 'CBSE',
          admissionType: app.admission_type || p.admissionType || 'fresh',
          contactPhone: app.contact_phone || '',
          contactEmail: app.contact_email || '',
          parentName: p.parentName || '',
          fatherName: p.fatherName || '',
          motherName: p.motherName || '',
          guardianName: p.guardianName || '',
          fatherPhone: p.fatherPhone || '',
          motherPhone: p.motherPhone || '',
          occupation: p.occupation || '',
          emergencyContact: p.emergencyContact || '',
          parentRelationship: p.parentRelationship || 'guardian',
          address: p.address || '',
          previousSchool: p.previousSchool || '',
          previousBoard: p.previousBoard || '',
          previousClass: p.previousClass || '',
          lastSession: p.lastSession || '',
          previousResult: p.previousResult || '',
          tcNumber: p.tcNumber || '',
          tcDate: p.tcDate || '',
          transferReason: p.transferReason || '',
          ageDeclarationConfirmed: Boolean(p.ageDeclarationConfirmed),
          ageDeclarationReason: p.ageDeclarationReason || '',
          accuracyConfirmed: Boolean(p.accuracyConfirmed),
          declarationAccepted: Boolean(p.declarationAccepted),
          cbseClass10Checks: {
            class9Passed: Boolean(p.cbseClass10Checks?.class9Passed),
            regularCourseCompleted: Boolean(p.cbseClass10Checks?.regularCourseCompleted),
            previousSchoolRecognised: Boolean(p.cbseClass10Checks?.previousSchoolRecognised),
            cbseApprovalNoted: Boolean(p.cbseClass10Checks?.cbseApprovalNoted),
          },
          photoPublicId: app.photo_public_id || p.photoPublicId || '',
          photoUrl: p.photoUrl || '',
          enableStudentLogin: Boolean(p.enableStudentLogin),
          studentEmail: p.studentEmail || '',
          studentPhone: p.studentPhone || '',
        });
        setApprovalChecklist((prev) => ({
          ...prev,
          guardianDetails: Boolean(app.parent_otp_verified || app.otp_verified || p.guardianName || p.fatherName),
          ...(app.approval_checklist || {}),
        }));
        setStep(Math.min(5, Math.max(1, Number(app.step_completed || 1))));
      }
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setActiveAppId(applicationId);
    setAdmitResult(null);
    loadApplication(applicationId);
  }, [applicationId, schoolId]);

  const checklistEval = detail?.checklistEvaluation;
  const documents = detail?.documents || [];
  const appRecord = detail?.application;
  const hasBirthCertUploaded = documents.some((d) => d.document_code === 'birth_certificate');
  const allApprovalTicked = APPROVAL_ITEMS.every(([k]) => Boolean(approvalChecklist[k]));

  function buildPayload(targetStep) {
    const resolvedParentName =
      form.parentName || form.fatherName || form.motherName || form.guardianName || '';
    return {
      applicantName: form.applicantName,
      dob: form.dob,
      gender: form.gender,
      bloodGroup: form.bloodGroup || null,
      nationality: form.nationality || 'Indian',
      academicYearId: Number(form.academicYearId),
      classId: Number(form.classId),
      sectionId: form.sectionId ? Number(form.sectionId) : null,
      board: form.board,
      admissionType: form.admissionType,
      contactPhone: form.contactPhone,
      contactEmail: form.contactEmail || '',
      parentName: resolvedParentName || undefined,
      fatherName: form.fatherName || null,
      motherName: form.motherName || null,
      guardianName: form.guardianName || null,
      fatherPhone: form.fatherPhone || null,
      motherPhone: form.motherPhone || null,
      occupation: form.occupation || null,
      emergencyContact: form.emergencyContact || null,
      parentRelationship: form.parentRelationship,
      address: form.address || undefined,
      previousSchool: form.previousSchool || undefined,
      previousBoard: form.previousBoard || null,
      previousClass: form.previousClass || undefined,
      lastSession: form.lastSession || null,
      previousResult: form.previousResult || null,
      tcNumber: form.tcNumber || null,
      tcDate: form.tcDate || null,
      transferReason: form.transferReason || null,
      ageDeclarationConfirmed: Boolean(form.ageDeclarationConfirmed),
      ageDeclarationReason: form.ageDeclarationReason || null,
      accuracyConfirmed: Boolean(form.accuracyConfirmed),
      declarationAccepted: Boolean(form.declarationAccepted),
      cbseClass10Checks: form.cbseClass10Checks,
      photoPublicId: form.photoPublicId || null,
      photoUrl: form.photoUrl || null,
      enableStudentLogin: Boolean(form.enableStudentLogin),
      studentEmail: form.studentEmail || '',
      studentPhone: form.studentPhone || '',
      stepCompleted: targetStep,
    };
  }

  async function saveDraftAndAdvance(targetStep) {
    setSaving(true);
    try {
      const payload = buildPayload(targetStep);
      if (!activeAppId) {
        const res = await adminErpApi.createApplication(schoolId, payload);
        const createdId = res?.data?.application?.id;
        setActiveAppId(createdId);
        pushToast('Application draft created.');
        await loadApplication(createdId);
        setStep(targetStep);
      } else {
        await adminErpApi.updateApplication(schoolId, activeAppId, payload);
        pushToast('Application step saved.');
        await loadApplication(activeAppId);
        setStep(targetStep);
      }
      await onSaved?.();
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    } finally {
      setSaving(false);
    }
  }

  async function handleSendOtp() {
    if (!activeAppId) return;
    setSaving(true);
    try {
      await adminErpApi.updateApplication(schoolId, activeAppId, buildPayload(Math.max(step, 2)));
      const res = await adminErpApi.sendParentOtp(schoolId, activeAppId);
      setDevOtpHint(res?.data?.devOtp || '');
      pushToast(`OTP sent via ${res?.data?.channel || 'phone/email'} (30s resend cooldown).`);
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    } finally {
      setSaving(false);
    }
  }

  async function handleVerifyOtp() {
    if (!activeAppId || !otpInput.trim()) return;
    setSaving(true);
    try {
      await adminErpApi.verifyParentOtp(schoolId, activeAppId, otpInput.trim());
      pushToast('Parent contact OTP verified.');
      setOtpInput('');
      setDevOtpHint('');
      await loadApplication(activeAppId);
      setStep(3);
      await onSaved?.();
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    } finally {
      setSaving(false);
    }
  }

  async function handleDocumentUpload(documentCode, documentLabel, file) {
    if (!activeAppId || !file) return;
    setUploadingDocCode(documentCode);
    try {
      const signRes = await adminErpApi.signAdmissionDocUpload(schoolId, activeAppId, documentCode);
      const sig = signRes?.data;
      if (sig?.mode === 'cloudinary_private' && sig?.uploadEndpoint) {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('api_key', sig.apiKey);
        fd.append('timestamp', String(sig.timestamp));
        fd.append('folder', sig.folder);
        fd.append('type', sig.type || 'authenticated');
        fd.append('signature', sig.signature);
        const cloudRes = await fetch(sig.uploadEndpoint, { method: 'POST', body: fd });
        const cloudJson = await cloudRes.json();
        if (!cloudRes.ok || !cloudJson?.public_id) {
          throw new Error(cloudJson?.error?.message || 'Private Cloudinary upload failed');
        }
        await adminErpApi.registerAdmissionDoc(schoolId, activeAppId, {
          documentCode,
          documentLabel,
          publicId: cloudJson.public_id,
          resourceType: cloudJson.resource_type || 'raw',
          originalFilename: file.name,
          mimeType: file.type || 'application/pdf',
          fileSizeBytes: file.size,
        });
      } else {
        await adminErpApi.uploadAdmissionDocBinary(schoolId, activeAppId, {
          documentCode,
          documentLabel,
          file,
        });
      }
      pushToast(`${documentLabel} uploaded privately.`);
      await loadApplication(activeAppId);
      await onSaved?.();
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    } finally {
      setUploadingDocCode('');
    }
  }

  async function handleOpenSignedDoc(docId) {
    try {
      const res = await adminErpApi.getAdmissionDocSignedUrl(schoolId, docId);
      const signedUrl = resolveSignedUrl(res?.data?.url);
      if (!signedUrl) throw new Error('Signed URL unavailable');
      window.open(signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    }
  }

  async function handleVerifyDoc(doc, verificationStatus) {
    const draft = docVerifyDraft[doc.id] || {};
    if (verificationStatus === 'rejected' && !draft.rejectReason?.trim()) {
      pushToast('Please enter a reject reason first.', { type: 'error' });
      return;
    }
    try {
      await adminErpApi.verifyAdmissionDoc(schoolId, doc.id, {
        verificationStatus,
        originalSeen: Boolean(draft.originalSeen ?? doc.original_seen),
        verificationNotes: draft.verificationNotes ?? doc.verification_notes ?? null,
        rejectReason: verificationStatus === 'rejected' ? draft.rejectReason : null,
      });
      pushToast(`Document marked ${verificationStatus}.`);
      await loadApplication(activeAppId);
      await onSaved?.();
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    }
  }

  async function handleAdmitStudent() {
    if (!activeAppId) return;
    if (!form.academicYearId || !form.classId || !form.sectionId) {
      pushToast('Academic Year, Class, and Section are required for class allotment.', { type: 'error' });
      return;
    }
    if (!form.accuracyConfirmed || !form.declarationAccepted) {
      pushToast('Confirm accuracy and declaration before approval.', { type: 'error' });
      return;
    }
    if (!allApprovalTicked) {
      pushToast('All 8 approval checklist items must be ticked before approving.', { type: 'error' });
      return;
    }
    setSaving(true);
    try {
      await adminErpApi.updateApplication(schoolId, activeAppId, buildPayload(5));
      const res = await adminErpApi.admitApplication(schoolId, activeAppId, {
        academicYearId: Number(form.academicYearId),
        classId: Number(form.classId),
        sectionId: Number(form.sectionId),
        approvalChecklist,
        enableStudentLogin: Boolean(form.enableStudentLogin),
      });
      setAdmitResult(res?.data);
      pushToast(`Admitted! Scholar No: ${res?.data?.scholarNumber}`);
      await loadApplication(activeAppId);
      await onSaved?.();
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    } finally {
      setSaving(false);
    }
  }

  async function handleRejectApplication() {
    if (!activeAppId) return;
    if (rejectReason.trim().length < 3) {
      pushToast('Enter a rejection reason (at least 3 characters).', { type: 'error' });
      return;
    }
    setSaving(true);
    try {
      await adminErpApi.rejectApplication(schoolId, activeAppId, rejectReason.trim());
      pushToast('Application rejected.');
      await loadApplication(activeAppId);
      await onSaved?.();
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="apple-card">
        <p style={{ margin: 0, color: 'var(--apple-text-secondary)' }}>Loading 5-step application wizard…</p>
      </div>
    );
  }

  const isLockedOutcome = appRecord?.status === 'approved' || appRecord?.status === 'rejected';

  return (
    <div className="apple-card" style={{ display: 'grid', gap: '1rem', borderColor: 'rgba(10, 132, 255, 0.28)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1.02rem' }}>
            {activeAppId
              ? `Application ${appRecord?.application_number || `#${activeAppId}`} — ${appRecord?.applicant_name || form.applicantName}`
              : 'New 5-Step Admission Application'}
          </h3>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.8rem', color: 'var(--apple-text-secondary)' }}>
            Student → Parent &amp; OTP → Previous School → Auto-Checklist Docs &amp; Verification → Approval Checklist &amp; Enroll
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          {appRecord?.status && <StatusPill status={appRecord.status} />}
          {onClose && (
            <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={onClose}>
              Close Wizard
            </button>
          )}
        </div>
      </div>

      {/* Stepper */}
      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
        {STEPS.map(([num, label]) => {
          const unlocked = num === 1 || Boolean(activeAppId);
          const active = step === num;
          const completed = Number(appRecord?.step_completed || 0) >= num;
          return (
            <button
              key={num}
              type="button"
              disabled={!unlocked}
              className={`apple-btn apple-btn-sm ${active ? 'apple-btn-primary' : 'apple-btn-ghost'}`}
              style={{
                border: active ? 'none' : '1px solid var(--apple-border)',
                opacity: unlocked ? 1 : 0.45,
              }}
              onClick={() => setStep(num)}
            >
              {completed && !active ? <CheckCircle2 size={13} aria-hidden="true" /> : null}
              {label}
            </button>
          );
        })}
      </div>

      {admitResult && (
        <div className="apple-card" style={{ background: 'rgba(48, 209, 88, 0.08)', borderColor: 'rgba(48, 209, 88, 0.35)' }}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <UserCheck size={16} aria-hidden="true" /> Student Admitted &amp; Enrolled Successfully
          </strong>
          <div style={{ marginTop: '0.4rem', fontSize: '0.88rem', display: 'flex', flexWrap: 'wrap', gap: '1.25rem' }}>
            <span>Scholar Number: <strong>{admitResult.scholarNumber}</strong></span>
            <span>Enrollment Number: <strong>{admitResult.enrollmentNumber}</strong></span>
            <span>Parent Linked: <strong>{admitResult.parentLinked ? 'Yes' : 'No'}</strong></span>
          </div>
        </div>
      )}

      {/* STEP 1: Student Details */}
      {step === 1 && (
        <form
          className="apple-form-grid"
          onSubmit={(e) => {
            e.preventDefault();
            saveDraftAndAdvance(2);
          }}
        >
          <div className="apple-field"><label>Applicant Full Name</label><input className="apple-input" required value={form.applicantName} onChange={(e) => setForm({ ...form, applicantName: e.target.value })} /></div>
          <div className="apple-field"><label>Date of Birth</label><input type="date" className="apple-input" required value={form.dob} onChange={(e) => setForm({ ...form, dob: e.target.value })} /></div>
          <div className="apple-field">
            <label>Gender</label>
            <select className="apple-select" value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
              <option value="male">Male</option><option value="female">Female</option><option value="other">Other</option>
            </select>
          </div>
          <div className="apple-field"><label>Blood Group (optional)</label><input className="apple-input" placeholder="O+, B+, AB-..." value={form.bloodGroup} onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })} /></div>
          <div className="apple-field"><label>Nationality</label><input className="apple-input" value={form.nationality} onChange={(e) => setForm({ ...form, nationality: e.target.value })} /></div>
          <div className="apple-field">
            <label>Academic Session</label>
            <select className="apple-select" required value={form.academicYearId} onChange={(e) => setForm({ ...form, academicYearId: e.target.value })}>
              <option value="">Select Session</option>
              {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
            </select>
          </div>
          <div className="apple-field">
            <label>Admission Class</label>
            <select className="apple-select" required value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value, sectionId: '' })}>
              <option value="">Select Class</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="apple-field">
            <label>Preferred Section</label>
            <select className="apple-select" value={form.sectionId} onChange={(e) => setForm({ ...form, sectionId: e.target.value })}>
              <option value="">Assign at Allotment</option>
              {filteredSections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div className="apple-field"><label>Primary Parent Phone</label><input className="apple-input" required value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} /></div>
          <div className="apple-field"><label>Primary Parent Email (optional)</label><input type="email" className="apple-input" value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} /></div>
          <div style={{ gridColumn: 'span 2' }}>
            <CloudinaryUploadField
              schoolId={schoolId}
              folder="students"
              label="Student Photo Upload (Cloudinary)"
              valueUrl={form.photoUrl}
              publicId={form.photoPublicId}
              onChange={({ publicId, url }) => setForm((prev) => ({ ...prev, photoPublicId: publicId, photoUrl: url }))}
            />
          </div>
          <div className="apple-field" style={{ gridColumn: '1 / -1', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input type="checkbox" checked={form.enableStudentLogin} onChange={(e) => setForm({ ...form, enableStudentLogin: e.target.checked })} />
              Enable Student Login (subject to class eligibility policy)
            </label>
            {form.enableStudentLogin && (
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <input type="email" className="apple-input" style={{ width: 200 }} placeholder="Student Email (for login)" value={form.studentEmail} onChange={(e) => setForm({ ...form, studentEmail: e.target.value })} />
                <input className="apple-input" style={{ width: 170 }} placeholder="Or Student Phone" value={form.studentPhone} onChange={(e) => setForm({ ...form, studentPhone: e.target.value })} />
              </div>
            )}
            <button type="submit" className="apple-btn apple-btn-primary" disabled={saving || isLockedOutcome}>
              {saving ? 'Saving…' : activeAppId ? 'Save Step 1 & Continue →' : 'Create Draft & Continue →'}
            </button>
          </div>
        </form>
      )}

      {/* STEP 2: Parent / Guardian Details & OTP */}
      {step === 2 && activeAppId && (
        <div style={{ display: 'grid', gap: '0.9rem' }}>
          <div className="apple-form-grid">
            <div className="apple-field"><label>Father Name</label><input className="apple-input" value={form.fatherName} onChange={(e) => setForm({ ...form, fatherName: e.target.value })} /></div>
            <div className="apple-field"><label>Father Phone</label><input className="apple-input" value={form.fatherPhone} onChange={(e) => setForm({ ...form, fatherPhone: e.target.value })} /></div>
            <div className="apple-field"><label>Mother Name</label><input className="apple-input" value={form.motherName} onChange={(e) => setForm({ ...form, motherName: e.target.value })} /></div>
            <div className="apple-field"><label>Mother Phone</label><input className="apple-input" value={form.motherPhone} onChange={(e) => setForm({ ...form, motherPhone: e.target.value })} /></div>
            <div className="apple-field"><label>Primary Guardian Name</label><input className="apple-input" value={form.guardianName || form.parentName} onChange={(e) => setForm({ ...form, guardianName: e.target.value, parentName: e.target.value })} /></div>
            <div className="apple-field">
              <label>Primary Relationship</label>
              <select className="apple-select" value={form.parentRelationship} onChange={(e) => setForm({ ...form, parentRelationship: e.target.value })}>
                <option value="father">Father</option><option value="mother">Mother</option><option value="guardian">Guardian</option>
              </select>
            </div>
            <div className="apple-field"><label>Parent Occupation (optional)</label><input className="apple-input" value={form.occupation} onChange={(e) => setForm({ ...form, occupation: e.target.value })} /></div>
            <div className="apple-field"><label>Emergency Contact</label><input className="apple-input" value={form.emergencyContact} onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })} /></div>
            <div className="apple-field"><label>OTP Verification Phone</label><input className="apple-input" value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} /></div>
            <div className="apple-field"><label>OTP Verification Email (optional)</label><input type="email" className="apple-input" value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} /></div>
            <div className="apple-field" style={{ gridColumn: '1 / -1' }}><label>Residential Address</label><input className="apple-input" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            <button type="button" className="apple-btn apple-btn-ghost" onClick={handleSendOtp} disabled={saving || isLockedOutcome}>
              <KeyRound size={15} aria-hidden="true" /> Send Parent OTP
            </button>
            <input className="apple-input" style={{ maxWidth: 180 }} placeholder="Enter 6-digit OTP" value={otpInput} onChange={(e) => setOtpInput(e.target.value)} />
            <button type="button" className="apple-btn apple-btn-primary" onClick={handleVerifyOtp} disabled={saving || !otpInput.trim() || isLockedOutcome}>
              Verify OTP
            </button>
            <StatusPill status={appRecord?.parent_otp_verified || appRecord?.otp_verified ? 'verified' : 'pending'} />
            {devOtpHint && <span className="apple-pill apple-pill-info">Dev OTP: {devOtpHint}</span>}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
            <button type="button" className="apple-btn apple-btn-ghost" onClick={() => setStep(1)}>← Back</button>
            <button type="button" className="apple-btn apple-btn-primary" onClick={() => saveDraftAndAdvance(3)} disabled={saving}>
              Save Parent &amp; Proceed to Previous School →
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: Previous School & Transfer Eligibility */}
      {step === 3 && activeAppId && (
        <div style={{ display: 'grid', gap: '0.9rem' }}>
          <div className="apple-form-grid">
            <div className="apple-field">
              <label>Target Board</label>
              <select className="apple-select" value={form.board} onChange={(e) => setForm({ ...form, board: e.target.value })}>
                {['CBSE', 'ICSE', 'STATE', 'IB', 'IGCSE'].map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            </div>
            <div className="apple-field">
              <label>Admission Type</label>
              <select className="apple-select" value={form.admissionType} onChange={(e) => setForm({ ...form, admissionType: e.target.value })}>
                <option value="fresh">New / Fresh Admission</option>
                <option value="transfer">Transfer Admission</option>
                <option value="mid_term">Mid-Term Transfer</option>
                <option value="cbse_class10_transfer">CBSE Class 10 Transfer</option>
              </select>
            </div>
            <div className="apple-field"><label>Previous School Name</label><input className="apple-input" value={form.previousSchool} onChange={(e) => setForm({ ...form, previousSchool: e.target.value })} /></div>
            <div className="apple-field"><label>Previous Board</label><input className="apple-input" placeholder="CBSE / ICSE / State" value={form.previousBoard} onChange={(e) => setForm({ ...form, previousBoard: e.target.value })} /></div>
            <div className="apple-field"><label>Previous Class</label><input className="apple-input" placeholder="e.g. Class 9" value={form.previousClass} onChange={(e) => setForm({ ...form, previousClass: e.target.value })} /></div>
            <div className="apple-field"><label>Last Academic Session</label><input className="apple-input" placeholder="2025-26" value={form.lastSession} onChange={(e) => setForm({ ...form, lastSession: e.target.value })} /></div>
            <div className="apple-field"><label>Last Result / Percentage</label><input className="apple-input" placeholder="Passed / 84%" value={form.previousResult} onChange={(e) => setForm({ ...form, previousResult: e.target.value })} /></div>
            <div className="apple-field"><label>Previous TC Number</label><input className="apple-input" value={form.tcNumber} onChange={(e) => setForm({ ...form, tcNumber: e.target.value })} /></div>
            <div className="apple-field"><label>Previous TC Date</label><input type="date" className="apple-input" value={form.tcDate} onChange={(e) => setForm({ ...form, tcDate: e.target.value })} /></div>
            <div className="apple-field"><label>Reason for Leaving (optional)</label><input className="apple-input" value={form.transferReason} onChange={(e) => setForm({ ...form, transferReason: e.target.value })} /></div>
          </div>

          {form.board === 'CBSE' && form.admissionType === 'cbse_class10_transfer' && (
            <div className="apple-card" style={{ background: 'rgba(245, 158, 11, 0.08)', borderColor: 'rgba(245, 158, 11, 0.35)', display: 'grid', gap: '0.5rem' }}>
              <strong style={{ color: '#b45309' }}>CBSE Class 10 Direct Transfer Validation</strong>
              <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--apple-text-secondary)' }}>
                Auto-admission is blocked if Class 9 academic record is missing; flagged for staff verification.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', fontSize: '0.84rem' }}>
                {[
                  ['class9Passed', 'Class 9 passed from previous school'],
                  ['regularCourseCompleted', 'Regular Class 9 course completed'],
                  ['previousSchoolRecognised', 'Previous school recognized & affiliated'],
                  ['cbseApprovalNoted', 'CBSE transfer / relocation approval noted'],
                ].map(([key, label]) => (
                  <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(form.cbseClass10Checks?.[key])}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          cbseClass10Checks: { ...prev.cbseClass10Checks, [key]: e.target.checked },
                        }))
                      }
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
            <button type="button" className="apple-btn apple-btn-ghost" onClick={() => setStep(2)}>← Back</button>
            <button type="button" className="apple-btn apple-btn-primary" onClick={() => saveDraftAndAdvance(4)} disabled={saving}>
              Save &amp; Load Document Checklist →
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: Auto-Generated Private Docs & Verification Desk */}
      {step === 4 && activeAppId && (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <div className="apple-card" style={{ background: 'rgba(10, 132, 255, 0.05)', padding: '0.75rem 1rem', fontSize: '0.84rem' }}>
            <strong>Auto-Generated Checklist ({form.board} • {form.admissionType}):</strong>{' '}
            Stored privately with <code>public_id</code> only and viewed via short-lived signed URLs. Optional documents never
            block submit; missing TC or Birth Certificate never auto-rejects.
          </div>

          {!hasBirthCertUploaded && (
            <div className="apple-card" style={{ display: 'grid', gap: '0.5rem', background: 'rgba(10, 132, 255, 0.04)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.86rem', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={Boolean(form.ageDeclarationConfirmed)}
                  onChange={(e) => setForm({ ...form, ageDeclarationConfirmed: e.target.checked })}
                />
                Birth Certificate Missing — Use Parent Age Declaration Workflow
              </label>
              {form.ageDeclarationConfirmed && (
                <input
                  className="apple-input"
                  placeholder="Enter age declaration reference / reason (do not request Aadhaar)"
                  value={form.ageDeclarationReason}
                  onChange={(e) => setForm({ ...form, ageDeclarationReason: e.target.value })}
                />
              )}
            </div>
          )}

          <div className="table-wrapper" tabIndex={0} role="region" aria-label="Auto-generated document checklist">
            <table className="apple-table">
              <thead>
                <tr>
                  <th>Checklist Item</th>
                  <th>Requirement</th>
                  <th>Uploaded Asset (public_id)</th>
                  <th>Status</th>
                  <th>Upload Private File</th>
                </tr>
              </thead>
              <tbody>
                {(checklistEval?.checklist || []).map((item) => (
                  <tr key={item.documentCode}>
                    <td>
                      <strong>{item.documentName}</strong>
                      {item.isStatutory && <span className="apple-pill apple-pill-warning" style={{ marginLeft: 6 }}>STATUTORY</span>}
                      {item.conditionNotes && (
                        <div style={{ fontSize: '0.76rem', color: 'var(--apple-text-secondary)' }}>{item.conditionNotes}</div>
                      )}
                    </td>
                    <td><StatusPill status={item.requirementLevel} /></td>
                    <td style={{ fontSize: '0.8rem' }}>
                      {item.uploadedDocument ? (
                        <div>
                          <div>{item.uploadedDocument.original_filename}</div>
                          <code style={{ fontSize: '0.72rem', color: 'var(--apple-text-secondary)' }}>{item.uploadedDocument.public_id}</code>
                        </div>
                      ) : (
                        <span style={{ color: 'var(--apple-text-secondary)' }}>
                          {item.nonBlockingFollowUp ? 'Pending follow-up (non-blocking)' : 'Not uploaded'}
                        </span>
                      )}
                    </td>
                    <td><StatusPill status={item.status} /></td>
                    <td>
                      <label className="apple-btn apple-btn-ghost apple-btn-sm" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Upload size={13} aria-hidden="true" />
                        {uploadingDocCode === item.documentCode ? 'Uploading…' : item.uploadedDocument ? 'Replace' : 'Upload'}
                        <input
                          type="file"
                          accept=".pdf,image/png,image/jpeg,image/webp"
                          style={{ display: 'none' }}
                          disabled={Boolean(uploadingDocCode) || isLockedOutcome}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) handleDocumentUpload(item.documentCode, item.documentName, f);
                          }}
                        />
                      </label>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {documents.length > 0 && (
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Document verification desk">
              <table className="apple-table">
                <thead>
                  <tr>
                    <th>Verification Desk Document</th>
                    <th>Signed Preview</th>
                    <th>Original Seen</th>
                    <th>Notes &amp; Rejection Reason</th>
                    <th>Audit</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {documents.map((doc) => {
                    const draft = docVerifyDraft[doc.id] || {};
                    const seen = draft.originalSeen ?? doc.original_seen ?? false;
                    return (
                      <tr key={doc.id}>
                        <td>
                          <strong>{doc.document_label}</strong>
                          <div><StatusPill status={doc.verification_status} /></div>
                        </td>
                        <td>
                          <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => handleOpenSignedDoc(doc.id)}>
                            <ExternalLink size={13} aria-hidden="true" /> Signed URL
                          </button>
                        </td>
                        <td>
                          <input
                            type="checkbox"
                            checked={Boolean(seen)}
                            onChange={(e) => setDocVerifyDraft((prev) => ({ ...prev, [doc.id]: { ...prev[doc.id], originalSeen: e.target.checked } }))}
                          />
                        </td>
                        <td>
                          <div style={{ display: 'grid', gap: '0.3rem', minWidth: 190 }}>
                            <input
                              className="apple-input"
                              placeholder="Verification notes"
                              value={draft.verificationNotes ?? doc.verification_notes ?? ''}
                              onChange={(e) => setDocVerifyDraft((prev) => ({ ...prev, [doc.id]: { ...prev[doc.id], verificationNotes: e.target.value } }))}
                            />
                            <input
                              className="apple-input"
                              placeholder="Reject reason"
                              value={draft.rejectReason ?? doc.reject_reason ?? ''}
                              onChange={(e) => setDocVerifyDraft((prev) => ({ ...prev, [doc.id]: { ...prev[doc.id], rejectReason: e.target.value } }))}
                            />
                          </div>
                        </td>
                        <td style={{ fontSize: '0.76rem', color: 'var(--apple-text-secondary)' }}>
                          {doc.verified_by_name ? `${doc.verified_by_name} (${String(doc.verified_at || '').slice(0, 10)})` : 'Pending'}
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                            <button type="button" className="apple-btn apple-btn-primary apple-btn-sm" onClick={() => handleVerifyDoc(doc, 'verified')} disabled={isLockedOutcome}>
                              <FileCheck size={13} aria-hidden="true" /> Verify
                            </button>
                            <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => handleVerifyDoc(doc, 'reupload_requested')} disabled={isLockedOutcome}>
                              Re-upload
                            </button>
                            <button type="button" className="apple-btn apple-btn-danger apple-btn-sm" onClick={() => handleVerifyDoc(doc, 'rejected')} disabled={isLockedOutcome}>
                              Reject
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
            <button type="button" className="apple-btn apple-btn-ghost" onClick={() => setStep(3)}>← Back</button>
            <button type="button" className="apple-btn apple-btn-primary" onClick={() => saveDraftAndAdvance(5)} disabled={saving}>
              Save &amp; Continue to Review &amp; Approval →
            </button>
          </div>
        </div>
      )}

      {/* STEP 5: Review, Declaration, 8-Item Approval Checklist & Enroll */}
      {step === 5 && activeAppId && (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <div className="apple-form-grid">
            <div className="apple-field">
              <label>Final Academic Session</label>
              <select className="apple-select" value={form.academicYearId} onChange={(e) => setForm({ ...form, academicYearId: e.target.value })} disabled={isLockedOutcome}>
                <option value="">Select Session</option>
                {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
              </select>
            </div>
            <div className="apple-field">
              <label>Allotted Class</label>
              <select className="apple-select" value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value, sectionId: '' })} disabled={isLockedOutcome}>
                <option value="">Select Class</option>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="apple-field">
              <label>Allotted Section (Required)</label>
              <select className="apple-select" required value={form.sectionId} onChange={(e) => setForm({ ...form, sectionId: e.target.value })} disabled={isLockedOutcome}>
                <option value="">Select Section</option>
                {filteredSections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          </div>

          <div className="apple-card" style={{ display: 'grid', gap: '0.55rem' }}>
            <strong style={{ fontSize: '0.9rem' }}>Applicant Declaration &amp; 8-Point Office Approval Checklist</strong>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', fontSize: '0.84rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" checked={Boolean(form.accuracyConfirmed)} onChange={(e) => setForm({ ...form, accuracyConfirmed: e.target.checked })} disabled={isLockedOutcome} />
                Accuracy of all student &amp; parent details confirmed
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" checked={Boolean(form.declarationAccepted)} onChange={(e) => setForm({ ...form, declarationAccepted: e.target.checked })} disabled={isLockedOutcome} />
                Parent / guardian declaration accepted
              </label>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.45rem', marginTop: '0.35rem', fontSize: '0.84rem' }}>
              {APPROVAL_ITEMS.map(([key, label]) => (
                <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(approvalChecklist[key])}
                    disabled={isLockedOutcome}
                    onChange={(e) => setApprovalChecklist({ ...approvalChecklist, [key]: e.target.checked })}
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>

          {!isLockedOutcome && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button type="button" className="apple-btn apple-btn-ghost" onClick={() => setStep(4)}>← Back</button>

              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <input className="apple-input" style={{ width: 220 }} placeholder="Rejection reason (if rejecting)" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
                <button type="button" className="apple-btn apple-btn-danger" onClick={handleRejectApplication} disabled={saving}>
                  <XCircle size={15} aria-hidden="true" /> Reject
                </button>
                <button
                  type="button"
                  className="apple-btn apple-btn-primary"
                  onClick={handleAdmitStudent}
                  disabled={saving || !form.sectionId || !allApprovalTicked || !form.accuracyConfirmed || !form.declarationAccepted}
                >
                  <UserCheck size={15} aria-hidden="true" /> {saving ? 'Enrolling…' : 'Approve & Generate Scholar No'}
                </button>
              </div>
            </div>
          )}

          {appRecord?.status === 'approved' && (
            <div style={{ fontSize: '0.88rem', color: 'var(--apple-text-secondary)' }}>
              Enrolled with Scholar No: <strong>{appRecord.generated_code || 'Assigned'}</strong>
            </div>
          )}
          {appRecord?.status === 'rejected' && (
            <div className="alert alert-error" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <ShieldAlert size={16} aria-hidden="true" /> Rejected: {appRecord.rejection_reason}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
