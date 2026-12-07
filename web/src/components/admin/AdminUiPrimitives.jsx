export function SectionHeader({ title, subtitle, actions }) {
  return (
    <div className="apple-section-header">
      <div>
        <h1 className="apple-section-title">{title}</h1>
        {subtitle && <p className="apple-section-sub">{subtitle}</p>}
      </div>
      {actions && <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, hint }) {
  return (
    <div className="apple-card">
      <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--apple-text-secondary)' }}>
        {label}
      </div>
      <div style={{ fontSize: '1.65rem', fontWeight: 800, letterSpacing: '-0.02em', marginTop: '0.35rem' }}>
        {value}
      </div>
      {hint && (
        <div style={{ fontSize: '0.76rem', color: 'var(--apple-text-secondary)', marginTop: '0.2rem' }}>
          {hint}
        </div>
      )}
    </div>
  );
}

export function StatusPill({ status }) {
  const norm = String(status || '').toLowerCase();
  let variant = 'info';
  if (['active', 'paid', 'approved', 'present', 'captured', 'returned', 'converted', 'pass', 'verified'].includes(norm)) {
    variant = 'success';
  } else if (['pending', 'partial', 'grace', 'limited', 'issued', 'contacted', 'visited', 'late', 'half_day', 'conditional', 'reupload_requested', 'invited', 'school_policy', 'required'].includes(norm)) {
    variant = 'warning';
  } else if (['expired', 'locked', 'suspended', 'rejected', 'absent', 'refunded', 'resigned', 'lost', 'transferred', 'unmarked', 'critical'].includes(norm)) {
    variant = 'danger';
  }
  return <span className={`apple-pill apple-pill-${variant}`}>{String(status || '—').toUpperCase()}</span>;
}

export function SkeletonRows({ rows = 4 }) {
  return (
    <div className="apple-card" style={{ display: 'grid', gap: '0.75rem' }}>
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="apple-skeleton" style={{ width: `${92 - idx * 8}%` }} />
      ))}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="apple-card" style={{ textAlign: 'center', padding: '2.5rem 1.25rem' }}>
      {Icon && (
        <div
          style={{
            width: 48,
            height: 48,
            margin: '0 auto 0.75rem',
            borderRadius: 14,
            background: 'var(--apple-accent-soft)',
            color: 'var(--apple-accent)',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <Icon size={22} aria-hidden="true" />
        </div>
      )}
      <h3 style={{ margin: '0 0 0.3rem', fontFamily: 'var(--apple-font)', fontSize: '1.05rem' }}>{title}</h3>
      {description && (
        <p style={{ margin: '0 auto 1rem', maxWidth: 420, color: 'var(--apple-text-secondary)', fontSize: '0.88rem' }}>
          {description}
        </p>
      )}
      {action}
    </div>
  );
}

export function PaginationBar({ meta, onPageChange }) {
  if (!meta || meta.totalPages <= 1) return null;
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.85rem', gap: '0.75rem', flexWrap: 'wrap' }}>
      <span style={{ fontSize: '0.82rem', color: 'var(--apple-text-secondary)' }}>
        Page {meta.page} of {meta.totalPages} ({meta.total} total)
      </span>
      <div style={{ display: 'flex', gap: '0.4rem' }}>
        <button
          type="button"
          className="apple-btn apple-btn-ghost apple-btn-sm"
          disabled={!meta.hasPrev}
          onClick={() => onPageChange(meta.page - 1)}
        >
          Previous
        </button>
        <button
          type="button"
          className="apple-btn apple-btn-ghost apple-btn-sm"
          disabled={!meta.hasNext}
          onClick={() => onPageChange(meta.page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}
