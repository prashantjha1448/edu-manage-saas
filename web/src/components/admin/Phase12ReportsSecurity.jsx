import { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { adminErpApi } from '../../api/adminErpApi.js';
import { getAccessToken } from '../../api/client.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useAdminQuery } from '../../hooks/useAdminQuery.js';
import { SectionHeader, StatCard } from './AdminUiPrimitives.jsx';
import SchoolAuditLogsPanel from './SchoolAuditLogsPanel.jsx';

export default function Phase12ReportsSecurity({ schoolId, meta }) {
  const { pushToast } = useToast();
  const canAnalytics =
    meta?.license?.features?.analytics === true && Boolean(meta?.permissions?.['reports.view']);
  const canAudit = Boolean(meta?.permissions?.['settings.view'] || meta?.permissions?.['settings.manage']);

  const tabs = [
    ...(canAnalytics ? [['analytics', 'Analytics & Exports']] : []),
    ...(canAudit || !canAnalytics ? [['audit', 'Audit Logs']] : []),
  ];

  const [subTab, setSubTab] = useState(canAnalytics ? 'analytics' : 'audit');
  const activeTab = tabs.some(([id]) => id === subTab) ? subTab : tabs[0]?.[0] || 'audit';

  const analyticsQ = useAdminQuery(() => adminErpApi.getAnalytics(schoolId), [schoolId], {
    enabled: canAnalytics && activeTab === 'analytics',
  });

  async function downloadExport(dataset) {
    try {
      const token = getAccessToken();
      const base = import.meta.env.VITE_API_BASE_URL || '/api/v1';
      const res = await fetch(`${base}/schools/${schoolId}/admin/erp/reports/exports/${dataset}`, {
        headers: { Authorization: `Bearer ${token}` },
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `school-${schoolId}-${dataset}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
      pushToast(`Exported ${dataset}.csv`);
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    }
  }

  const an = analyticsQ.data;

  return (
    <div>
      <SectionHeader
        title="Reports, Analytics & Audit Logs"
        subtitle="Executive insights, CSV/Excel & PDF exports, and activity audit trail."
        actions={
          <button type="button" className="apple-btn apple-btn-ghost no-print" onClick={() => window.print()}>
            <Printer size={14} aria-hidden="true" /> Print PDF Report
          </button>
        }
      />

      <div className="apple-tabs" role="tablist">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" className="apple-tab-btn" aria-selected={activeTab === id} onClick={() => setSubTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {activeTab === 'analytics' && (
        analyticsQ.error ? (
          <div className="apple-card">
            <div className="alert alert-error" role="alert">{analyticsQ.error}</div>
          </div>
        ) : (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <div className="apple-grid-stats">
            <StatCard label="Total Fees Billed" value={`₹${(Number(an?.fees?.total_billed_paise || 0) / 100).toLocaleString('en-IN')}`} />
            <StatCard label="Total Fees Collected" value={`₹${(Number(an?.fees?.total_collected_paise || 0) / 100).toLocaleString('en-IN')}`} hint={`${an?.fees?.open_invoices || 0} open invoices`} />
            <StatCard label="Total Expenses" value={`₹${(Number(an?.expenses?.total_expenses_paise || 0) / 100).toLocaleString('en-IN')}`} />
            <StatCard label="Avg Exam Score" value={`${an?.exams?.avg_percentage || 0}%`} hint={`${an?.exams?.total_marks || 0} graded papers`} />
          </div>

          <div className="apple-grid-2">
            <div className="apple-card">
              <strong style={{ display: 'block', marginBottom: '0.65rem' }}>Class-Wise Enrollment</strong>
              {(an?.classEnrollment || []).map((c) => (
                <div key={c.class_name} style={{ display: 'grid', gridTemplateColumns: '110px 1fr 44px', gap: '0.5rem', alignItems: 'center', marginBottom: '0.45rem', fontSize: '0.84rem' }}>
                  <span>{c.class_name}</span>
                  <div style={{ height: 10, borderRadius: 99, background: 'var(--apple-surface-muted)', overflow: 'hidden' }}>
                    <div style={{ width: `${Math.min(100, (c.student_count || 0) * 8)}%`, height: '100%', background: 'var(--apple-accent)' }} />
                  </div>
                  <strong>{c.student_count}</strong>
                </div>
              ))}
            </div>

            <div className="apple-card">
              <strong style={{ display: 'block', marginBottom: '0.65rem' }}>Excel / CSV Data Exports</strong>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                {['students', 'dues', 'attendance', 'audit'].map((ds) => (
                  <button key={ds} type="button" className="apple-btn apple-btn-primary apple-btn-sm" onClick={() => downloadExport(ds)}>
                    <Download size={13} aria-hidden="true" /> Export {ds}.csv
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
        )
      )}

      {activeTab === 'audit' && <SchoolAuditLogsPanel schoolId={schoolId} />}
    </div>
  );
}
