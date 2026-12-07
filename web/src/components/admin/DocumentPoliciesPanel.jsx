import { useMemo, useState } from 'react';
import { FileCheck2, RefreshCw, ShieldCheck } from 'lucide-react';
import { adminErpApi } from '../../api/adminErpApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useAdminQuery } from '../../hooks/useAdminQuery.js';
import { SkeletonRows, StatusPill } from './AdminUiPrimitives.jsx';

const DOCUMENT_OPTIONS = [
  ['birth_certificate', 'Birth Certificate'],
  ['transfer_certificate', 'Transfer Certificate (TC)'],
  ['report_card', 'Previous Class Marksheet / Report Card'],
  ['passport_photo', 'Student Passport Photo'],
  ['address_proof', 'Address / Residence Proof'],
  ['cbse_tc_countersigned', 'CBSE Countersigned TC & Approval'],
  ['migration_certificate', 'Migration Certificate'],
  ['character_certificate', 'Character Certificate'],
  ['medical_fitness', 'Medical Fitness Certificate'],
  ['caste_certificate', 'Caste / Category Certificate'],
  ['vaccination_record', 'Immunization / Vaccination Record'],
  ['age_declaration', 'Parent Age Declaration Affidavit'],
  ['ews_income_certificate', 'EWS / Income Certificate'],
  ['disability_certificate', 'Disability / Special Needs Certificate'],
  ['relocation_proof', 'Parent Relocation Proof (CBSE Cl.10)'],
];

const REQUIREMENT_LEVELS = [
  ['required', 'Required'],
  ['conditional', 'Conditional'],
  ['school_policy', 'School Policy'],
  ['optional', 'Optional'],
];

const BOARDS = ['ALL', 'CBSE', 'ICSE', 'STATE', 'IB', 'IGCSE'];

const ADMISSION_TYPES = [
  ['all', 'All Types'],
  ['fresh', 'Fresh Admission'],
  ['transfer', 'Transfer Admission'],
  ['mid_term', 'Mid-Term Transfer'],
  ['cbse_class10_transfer', 'CBSE Class 10 Transfer'],
];

export default function DocumentPoliciesPanel({ schoolId, canManage = false }) {
  const { pushToast } = useToast();
  const [simBoard, setSimBoard] = useState('CBSE');
  const [simType, setSimType] = useState('cbse_class10_transfer');
  const [simClassId, setSimClassId] = useState('');
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    documentCode: 'birth_certificate',
    documentName: 'Birth Certificate',
    requirementLevel: 'conditional',
    board: 'ALL',
    admissionType: 'all',
    minClassOrder: '',
    maxClassOrder: '',
    conditionNotes: '',
    isActive: true,
  });

  const classesQ = useAdminQuery(
    () => adminErpApi.listClasses(schoolId, { limit: 100, activeOnly: 'true' }),
    [schoolId]
  );
  const policiesQ = useAdminQuery(
    () =>
      adminErpApi.getDocumentPolicies(schoolId, {
        board: simBoard,
        admissionType: simType,
        ...(simClassId ? { classId: simClassId } : {}),
      }),
    [schoolId, simBoard, simType, simClassId]
  );

  const classes = useMemo(() => classesQ.data?.items || [], [classesQ.data]);
  const policies = policiesQ.data?.policies || [];
  const evaluated = policiesQ.data?.evaluated || null;

  const classByOrder = useMemo(() => {
    const m = new Map();
    for (const c of classes) {
      if (c.display_order != null && !m.has(Number(c.display_order))) {
        m.set(Number(c.display_order), c.name);
      }
    }
    return m;
  }, [classes]);

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await adminErpApi.upsertDocumentPolicy(schoolId, {
        documentCode: form.documentCode,
        documentName: form.documentName,
        requirementLevel: form.requirementLevel,
        board: form.board,
        admissionType: form.admissionType,
        minClassOrder: form.minClassOrder ? Number(form.minClassOrder) : null,
        maxClassOrder: form.maxClassOrder ? Number(form.maxClassOrder) : null,
        conditionNotes: form.conditionNotes || null,
        isActive: form.isActive,
      });
      pushToast('Document policy saved.');
      await policiesQ.reload();
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    } finally {
      setSaving(false);
    }
  }

  function loadIntoEditor(policy) {
    setForm({
      documentCode: policy.document_code,
      documentName: policy.document_name,
      requirementLevel: policy.requirement_level,
      board: policy.board || 'ALL',
      admissionType: policy.admission_type || 'all',
      minClassOrder: policy.min_class_order ?? '',
      maxClassOrder: policy.max_class_order ?? '',
      conditionNotes: policy.condition_notes || '',
      isActive: policy.is_active !== false,
    });
  }

  return (
    <div style={{ display: 'grid', gap: '1rem' }}>
      <div
        className="apple-card"
        style={{
          display: 'flex',
          gap: '0.75rem',
          alignItems: 'flex-start',
          background: 'rgba(10, 132, 255, 0.06)',
          borderColor: 'rgba(10, 132, 255, 0.25)',
        }}
      >
        <ShieldCheck size={18} style={{ color: 'var(--apple-accent)', marginTop: 2, flexShrink: 0 }} aria-hidden="true" />
        <div style={{ fontSize: '0.84rem', color: 'var(--apple-text-secondary)', lineHeight: 1.5 }}>
          <strong style={{ color: 'var(--apple-text)' }}>Non-blocking admission document rules:</strong>{' '}
          Optional documents never block application submission. Missing Transfer Certificate (TC) or Birth Certificate
          never auto-rejects an applicant — pending items remain flagged for office follow-up. CBSE Class 10 transfers
          automatically surface countersigned TC &amp; approval verification checks.
        </div>
      </div>

      {canManage && (
        <form className="apple-card apple-form-grid" onSubmit={handleSave}>
          <div className="apple-field">
            <label>Document Type</label>
            <select
              className="apple-select"
              value={form.documentCode}
              onChange={(e) => {
                const code = e.target.value;
                const found = DOCUMENT_OPTIONS.find(([c]) => c === code);
                setForm((prev) => ({
                  ...prev,
                  documentCode: code,
                  documentName: found ? found[1] : prev.documentName,
                }));
              }}
            >
              {DOCUMENT_OPTIONS.map(([code, label]) => (
                <option key={code} value={code}>{label}</option>
              ))}
            </select>
          </div>
          <div className="apple-field">
            <label>Display Label</label>
            <input
              className="apple-input"
              required
              value={form.documentName}
              onChange={(e) => setForm({ ...form, documentName: e.target.value })}
            />
          </div>
          <div className="apple-field">
            <label>Requirement Level</label>
            <select
              className="apple-select"
              value={form.requirementLevel}
              onChange={(e) => setForm({ ...form, requirementLevel: e.target.value })}
            >
              {REQUIREMENT_LEVELS.map(([val, label]) => (
                <option key={val} value={val}>{label}</option>
              ))}
            </select>
          </div>
          <div className="apple-field">
            <label>Board</label>
            <select className="apple-select" value={form.board} onChange={(e) => setForm({ ...form, board: e.target.value })}>
              {BOARDS.map((b) => <option key={b} value={b}>{b === 'ALL' ? 'All Boards' : b}</option>)}
            </select>
          </div>
          <div className="apple-field">
            <label>Admission Type</label>
            <select
              className="apple-select"
              value={form.admissionType}
              onChange={(e) => setForm({ ...form, admissionType: e.target.value })}
            >
              {ADMISSION_TYPES.map(([val, label]) => (
                <option key={val} value={val}>{label}</option>
              ))}
            </select>
          </div>
          <div className="apple-field">
            <label>From Class Order (optional)</label>
            <select
              className="apple-select"
              value={form.minClassOrder}
              onChange={(e) => setForm({ ...form, minClassOrder: e.target.value })}
            >
              <option value="">Any Class</option>
              {classes.map((c) => (
                <option key={c.id} value={c.display_order ?? c.id}>
                  {c.name} (Order {c.display_order ?? '—'})
                </option>
              ))}
            </select>
          </div>
          <div className="apple-field">
            <label>To Class Order (optional)</label>
            <select
              className="apple-select"
              value={form.maxClassOrder}
              onChange={(e) => setForm({ ...form, maxClassOrder: e.target.value })}
            >
              <option value="">Any Class</option>
              {classes.map((c) => (
                <option key={c.id} value={c.display_order ?? c.id}>
                  {c.name} (Order {c.display_order ?? '—'})
                </option>
              ))}
            </select>
          </div>
          <div className="apple-field" style={{ gridColumn: 'span 2' }}>
            <label>Condition / Office Guidance Notes</label>
            <input
              className="apple-input"
              placeholder="e.g. Required only for Class 10 CBSE mid-term or inter-state transfers"
              value={form.conditionNotes}
              onChange={(e) => setForm({ ...form, conditionNotes: e.target.value })}
            />
          </div>
          <div className="apple-field" style={{ justifyContent: 'flex-end' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: '0.35rem' }}>
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
              />
              Policy Active
            </label>
            <button type="submit" className="apple-btn apple-btn-primary" disabled={saving}>
              {saving ? 'Saving…' : 'Save Policy Rule'}
            </button>
          </div>
        </form>
      )}

      <div className="apple-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.85rem' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '0.96rem', display: 'flex', alignItems: 'center', gap: 6 }}>
              <FileCheck2 size={16} aria-hidden="true" /> Preview Checklist By Board, Class &amp; Admission Type
            </h3>
            <p style={{ margin: '0.2rem 0 0', fontSize: '0.8rem', color: 'var(--apple-text-secondary)' }}>
              Test which documents appear during admission Step 3 for a given board, class, and transfer type.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <select className="apple-select" style={{ width: 'auto' }} value={simBoard} onChange={(e) => setSimBoard(e.target.value)}>
              {BOARDS.filter((b) => b !== 'ALL').map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
            <select className="apple-select" style={{ width: 'auto' }} value={simType} onChange={(e) => setSimType(e.target.value)}>
              {ADMISSION_TYPES.filter(([v]) => v !== 'all').map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <select className="apple-select" style={{ width: 'auto' }} value={simClassId} onChange={(e) => setSimClassId(e.target.value)}>
              <option value="">Any Class</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => policiesQ.reload()}>
              <RefreshCw size={13} aria-hidden="true" /> Refresh
            </button>
          </div>
        </div>

        {evaluated && (
          <div style={{ marginBottom: '0.9rem', display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
            {(evaluated.checklist || []).map((item) => (
              <span
                key={item.policyId || item.documentCode}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '0.3rem 0.6rem',
                  borderRadius: 999,
                  fontSize: '0.78rem',
                  border: '1px solid var(--apple-border)',
                  background: 'var(--apple-surface-alt)',
                }}
              >
                <strong>{item.documentName}</strong>
                <StatusPill status={item.requirementLevel} />
              </span>
            ))}
            {evaluated.cbseClass10ChecksRequired && (
              <span className="apple-pill apple-pill-warning">CBSE CLASS 10 TRANSFER CHECKS ACTIVE</span>
            )}
          </div>
        )}

        {policiesQ.loading && !policies.length ? <SkeletonRows rows={4} /> : (
          <div className="table-wrapper" tabIndex={0} role="region" aria-label="Configured admission document policies">
            <table className="apple-table">
              <thead>
                <tr>
                  <th>Document</th>
                  <th>Requirement</th>
                  <th>Board</th>
                  <th>Admission Type</th>
                  <th>Class Range</th>
                  <th>Notes</th>
                  <th>Status</th>
                  {canManage && <th>Action</th>}
                </tr>
              </thead>
              <tbody>
                {policies.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <strong>{p.document_name}</strong>
                      <div style={{ fontSize: '0.74rem', color: 'var(--apple-text-secondary)', display: 'flex', gap: 6, alignItems: 'center', marginTop: 2 }}>
                        <code>{p.document_code}</code>
                        {p.is_statutory && <span className="apple-pill apple-pill-warning">STATUTORY</span>}
                      </div>
                    </td>
                    <td><StatusPill status={p.requirement_level} /></td>
                    <td>{p.board === 'ALL' ? 'All Boards' : p.board}</td>
                    <td>{p.admission_type}</td>
                    <td style={{ fontSize: '0.82rem' }}>
                      {p.min_class_order || p.max_class_order
                        ? `${classByOrder.get(Number(p.min_class_order)) || p.min_class_order || 'Start'} → ${classByOrder.get(Number(p.max_class_order)) || p.max_class_order || 'End'}`
                        : 'All Classes'}
                    </td>
                    <td style={{ fontSize: '0.8rem', color: 'var(--apple-text-secondary)', maxWidth: 260 }}>
                      {p.condition_notes || '—'}
                    </td>
                    <td><StatusPill status={p.is_active ? 'active' : 'suspended'} /></td>
                    {canManage && (
                      <td>
                        <button type="button" className="apple-btn apple-btn-ghost apple-btn-sm" onClick={() => loadIntoEditor(p)}>
                          Edit
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
