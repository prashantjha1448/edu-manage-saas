import { useDispatch, useSelector } from 'react-redux';
import { Activity, KeyRound, Megaphone, Settings, ShieldCheck, Ticket, Users } from 'lucide-react';
import { selectPlatformAuth, setSystemSubTab } from '../store/authSlice.js';
import {
  AnnouncementsPanel,
  PlatformSettingsPanel,
  PlatformStaffRbacPanel,
  SecurityAuditCenterPanel,
} from './PlatformAdminSystemPanels.jsx';
import TicketsCrashesPanel from './TicketsCrashesPanel.jsx';
import UsageErrorsSupportPanel from './UsageErrorsSupportPanel.jsx';

const SUB_TABS = [
  { id: 'tickets', label: 'Tickets', icon: Ticket },
  { id: 'announcements', label: 'Announcements', icon: Megaphone },
  { id: 'crashes', label: 'Crash Monitoring', icon: Activity },
  { id: 'audit', label: 'Support View & Usage', icon: ShieldCheck },
  { id: 'users', label: 'Platform Users & RBAC', icon: Users },
  { id: 'security', label: 'Security Audit Center', icon: KeyRound },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function SupportSystemPanel({ schools }) {
  const dispatch = useDispatch();
  const { admin, systemSubTab } = useSelector(selectPlatformAuth);

  return (
    <section aria-label="Support and System Administration">
      <div style={{ marginBottom: 14 }}>
        <h1 style={{ margin: 0, fontSize: 22 }}>Support &amp; System</h1>
        <p className="sa-muted" style={{ margin: '4px 0 0' }}>
          Manage school support threads, platform announcements, crash monitoring, staff RBAC, security audit trails, and global system settings.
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

      {systemSubTab === 'announcements' && <AnnouncementsPanel schools={schools} />}

      {systemSubTab === 'crashes' && <TicketsCrashesPanel schools={schools} view="crashes" />}

      {systemSubTab === 'audit' && <UsageErrorsSupportPanel schools={schools} />}

      {systemSubTab === 'users' && <PlatformStaffRbacPanel currentAdmin={admin} />}

      {systemSubTab === 'security' && <SecurityAuditCenterPanel schools={schools} />}

      {systemSubTab === 'settings' && <PlatformSettingsPanel />}
    </section>
  );
}
