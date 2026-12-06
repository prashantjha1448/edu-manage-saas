import { useDispatch, useSelector } from 'react-redux';
import { Activity, KeyRound, Settings, ShieldAlert, ShieldCheck, Ticket, Users } from 'lucide-react';
import { selectPlatformAuth, setSystemSubTab } from '../store/authSlice.js';
import TicketsCrashesPanel from './TicketsCrashesPanel.jsx';
import UsageErrorsSupportPanel from './UsageErrorsSupportPanel.jsx';

const SUB_TABS = [
  { id: 'tickets', label: 'Tickets', icon: Ticket },
  { id: 'crashes', label: 'Crash Monitoring', icon: Activity },
  { id: 'audit', label: 'Audit Logs & Support View', icon: ShieldCheck },
  { id: 'users', label: 'Platform Users', icon: Users },
  { id: 'security', label: 'Security', icon: KeyRound },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function SupportSystemPanel({ schools }) {
  const dispatch = useDispatch();
  const { admin, systemSubTab, devBypassNotice } = useSelector(selectPlatformAuth);

  return (
    <section aria-label="Support and System Administration">
      <div style={{ marginBottom: 14 }}>
        <h1 style={{ margin: 0, fontSize: 22 }}>Support &amp; System</h1>
        <p className="sa-muted" style={{ margin: '4px 0 0' }}>
          Manage school support tickets, server crash monitoring, audited support logs, platform access, and system settings.
        </p>
      </div>

      <nav className="sa-tabs" aria-label="Support and System sub-navigation">
        {SUB_TABS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className="sa-tab"
              aria-current={systemSubTab === item.id ? 'page' : undefined}
              onClick={() => dispatch(setSystemSubTab(item.id))}
            >
              <Icon size={14} aria-hidden="true" />
              {item.label}
            </button>
          );
        })}
      </nav>

      {systemSubTab === 'tickets' && <TicketsCrashesPanel schools={schools} view="tickets" />}

      {systemSubTab === 'crashes' && <TicketsCrashesPanel schools={schools} view="crashes" />}

      {systemSubTab === 'audit' && <UsageErrorsSupportPanel schools={schools} />}

      {systemSubTab === 'users' && (
        <div className="sa-card">
          <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>Platform Staff &amp; RBAC</h2>
          <p className="sa-muted" style={{ marginTop: 0 }}>
            Granular platform roles (Owner, Super Admin, Verification Manager, Billing Manager, Support Manager, Technical Admin) arrive in Phase 5.
          </p>
          <div className="sa-subcard">
            <strong>Current Signed-In Platform Owner:</strong> {admin?.name} ({admin?.email})
          </div>
        </div>
      )}

      {systemSubTab === 'security' && (
        <div className="sa-card">
          <div className="sa-actions" style={{ marginBottom: 10 }}>
            <ShieldAlert size={18} aria-hidden="true" />
            <h2 style={{ margin: 0, fontSize: 18 }}>Platform Security &amp; 2FA Policy</h2>
          </div>
          <div className="sa-subcard" style={{ marginBottom: 10 }}>
            <strong>2FA Enforcement Status:</strong>{' '}
            {devBypassNotice
              ? 'Non-Production Dev Bypass Active (automatically blocked when NODE_ENV=production).'
              : 'Mandatory TOTP 2FA Verified'}
          </div>
          <p className="sa-muted" style={{ margin: 0 }}>
            Token Audience: <code>platform-admin</code> (strictly isolated from <code>school-user</code> tokens). Login history, failed attempt viewer, and admin recovery controls expand in Phases 4–5.
          </p>
        </div>
      )}

      {systemSubTab === 'settings' && (
        <div className="sa-card">
          <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>Platform Configuration</h2>
          <p className="sa-muted" style={{ margin: 0 }}>
            Appearance theme can be toggled anytime from the top navigation bar. Email/SMS/OTP/password/session/retention/maintenance configuration will be managed here in Phase 5.
          </p>
        </div>
      )}
    </section>
  );
}
