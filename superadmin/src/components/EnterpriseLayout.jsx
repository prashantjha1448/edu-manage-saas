import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  Bell,
  LogOut,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext.jsx';
import {
  navigateToSchoolDetail,
  navigateToSystemTab,
  selectPlatformAuth,
  setActiveTab,
  setSelectedSchoolId,
  toggleSidebar,
} from '../store/authSlice.js';
import {
  formatApiError,
  useGetNotificationsFeedQuery,
  useGlobalSearchQuery,
  useLogoutPlatformMutation,
} from '../store/platformApi.js';
import { formatInr, statusTone } from '../utils/formatters.js';

const THEME_ICON = {
  system: Monitor,
  light: Sun,
  dark: Moon,
};

export default function EnterpriseLayout({ navItems, children }) {
  const dispatch = useDispatch();
  const { theme, cycleTheme } = useTheme();
  const { admin, activeTab, sidebarCollapsed } = useSelector(selectPlatformAuth);
  const [logoutPlatform, { isLoading: loggingOut }] = useLogoutPlatformMutation();

  const searchContainerRef = useRef(null);
  const notifContainerRef = useRef(null);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [searchPage, setSearchPage] = useState(1);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setSearchPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    function handlePointerDown(event) {
      if (
        searchOpen &&
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target)
      ) {
        setSearchOpen(false);
      }
      if (
        notifOpen &&
        notifContainerRef.current &&
        !notifContainerRef.current.contains(event.target)
      ) {
        setNotifOpen(false);
      }
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setSearchOpen(false);
        setNotifOpen(false);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [searchOpen, notifOpen]);

  const {
    data: searchResults,
    isFetching: searching,
    error: searchError,
  } = useGlobalSearchQuery(
    { q: debouncedQuery, page: searchPage, limit: 6 },
    { skip: debouncedQuery.length < 1 },
  );

  const {
    data: notifications = [],
    error: notifError,
    refetch: refetchNotifs,
  } = useGetNotificationsFeedQuery();

  const ThemeIcon = THEME_ICON[theme] || Monitor;

  function navigateToResult(tab, schoolId, openDetail = false) {
    if (openDetail && schoolId) {
      dispatch(navigateToSchoolDetail(schoolId));
    } else if (tab === 'tickets' || tab === 'crashes') {
      dispatch(navigateToSystemTab({ subTab: tab, schoolId }));
    } else if (tab === 'leads' || tab === 'applications') {
      dispatch(setSelectedSchoolId(schoolId || ''));
      dispatch(setActiveTab('applications'));
    } else {
      dispatch(setSelectedSchoolId(schoolId || ''));
      dispatch(setActiveTab(tab));
    }
    setSearchOpen(false);
    setNotifOpen(false);
  }

  return (
    <div className={`sa-shell ${sidebarCollapsed ? 'collapsed' : ''}`}>
      <aside className="sa-sidebar" aria-label="Super Admin Sidebar">
        <div className="sa-side-top">
          <div className="sa-brand">
            <ShieldCheck size={20} aria-hidden="true" />
            <span className="sa-brand-text">SchoolHub Admin</span>
          </div>
          <button
            type="button"
            className="sa-btn"
            style={{ minHeight: 34, padding: '4px 8px' }}
            onClick={() => dispatch(toggleSidebar())}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
          </button>
        </div>

        <nav className="sa-side-nav" aria-label="Platform sections">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className="sa-nav-btn"
                title={item.label}
                aria-current={activeTab === item.id ? 'page' : undefined}
                onClick={() => {
                  dispatch(setSelectedSchoolId(''));
                  dispatch(setActiveTab(item.id));
                }}
              >
                <Icon size={17} aria-hidden="true" />
                <span className="sa-nav-label">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sa-side-foot">
          <div className="sa-side-foot-text">
            <div><strong>{admin?.name}</strong></div>
            <div>{admin?.email}</div>
          </div>
        </div>
      </aside>

      <div className="sa-workspace">
        <header className="sa-topbar">
          <div className="sa-search-wrap" ref={searchContainerRef}>
            <Search size={16} className="sa-search-icon" aria-hidden="true" />
            <input
              type="search"
              className="sa-search-input"
              aria-label="Global search across schools, leads, invoices, tickets"
              placeholder="Search schools, tickets, invoices, leads…"
              value={searchInput}
              onFocus={() => {
                setNotifOpen(false);
                setSearchOpen(true);
              }}
              onChange={(e) => {
                setNotifOpen(false);
                setSearchInput(e.target.value);
                setSearchOpen(true);
              }}
            />
            {searchOpen && debouncedQuery && (
              <div className="sa-popover" role="region" aria-label="Global search results">
                <div className="sa-actions" style={{ justifyContent: 'space-between' }}>
                  <strong style={{ fontSize: 13 }}>Search: &ldquo;{debouncedQuery}&rdquo;</strong>
                  <button type="button" className="sa-btn" style={{ minHeight: 28, padding: '2px 8px', fontSize: 12 }} onClick={() => setSearchOpen(false)}>
                    Close
                  </button>
                </div>
                {searching && <div className="sa-muted" style={{ marginTop: 8 }}>Searching…</div>}
                {searchError && (
                  <div className="sa-banner error" role="alert" style={{ marginTop: 8 }}>
                    {formatApiError(searchError, 'Search failed.')}
                  </div>
                )}
                {searchResults && !searchError && (
                  <>
                    {(searchResults.schools || []).map((s) => (
                      <button key={`s-${s.id}`} type="button" className="sa-pop-item" onClick={() => navigateToResult('schools', s.id, true)}>
                        <strong>School:</strong> {s.name} ({s.code}) · <span className={`sa-badge ${statusTone(s.license_status)}`}>{s.license_status || 'none'}</span>
                      </button>
                    ))}
                    {(searchResults.tickets || []).map((t) => (
                      <button key={`t-${t.id}`} type="button" className="sa-pop-item" onClick={() => navigateToResult('tickets', t.school_id)}>
                        <strong>Ticket {t.ticket_code}:</strong> {t.subject} ({t.school_code})
                      </button>
                    ))}
                    {(searchResults.purchases || []).map((p) => (
                      <button key={`p-${p.id}`} type="button" className="sa-pop-item" onClick={() => navigateToResult('billing', p.school_id)}>
                        <strong>Invoice {p.invoice_number}:</strong> {p.school_name} · {formatInr(p.amount_paise)}
                      </button>
                    ))}
                    {(searchResults.inquiries || []).map((i) => (
                      <button key={`i-${i.id}`} type="button" className="sa-pop-item" onClick={() => navigateToResult('leads', null)}>
                        <strong>Lead {i.reference_code}:</strong> {i.school_name} ({i.status})
                      </button>
                    ))}
                    {!(searchResults.schools?.length || searchResults.tickets?.length || searchResults.purchases?.length || searchResults.inquiries?.length) && !searching && (
                      <div className="sa-muted" style={{ marginTop: 8 }}>No matches found.</div>
                    )}
                    {searchResults.pagination?.totalPages > 1 && (
                      <div className="sa-actions" style={{ justifyContent: 'space-between', marginTop: 10 }}>
                        <button
                          type="button"
                          className="sa-btn"
                          style={{ minHeight: 28, padding: '2px 10px', fontSize: 12 }}
                          disabled={searchPage <= 1 || searching}
                          onClick={() => setSearchPage((p) => Math.max(1, p - 1))}
                        >
                          Prev
                        </button>
                        <span className="sa-muted">
                          Page {searchResults.pagination.page} / {searchResults.pagination.totalPages} ({searchResults.pagination.total} total)
                        </span>
                        <button
                          type="button"
                          className="sa-btn"
                          style={{ minHeight: 28, padding: '2px 10px', fontSize: 12 }}
                          disabled={searchPage >= searchResults.pagination.totalPages || searching}
                          onClick={() => setSearchPage((p) => p + 1)}
                        >
                          Next
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          <div className="sa-actions">
            <div className="sa-notif-wrap" ref={notifContainerRef}>
              <button
                type="button"
                className="sa-btn"
                aria-expanded={notifOpen}
                aria-label={`Notifications (${notifications.length})`}
                onClick={() => {
                  const nextOpen = !notifOpen;
                  setSearchOpen(false);
                  setNotifOpen(nextOpen);
                  if (nextOpen) refetchNotifs();
                }}
              >
                <Bell size={15} aria-hidden="true" />
                Alerts ({notifications.length})
              </button>
              {notifOpen && (
                <div className="sa-popover sa-notif-popover" role="region" aria-label="Notification center">
                  <div className="sa-actions" style={{ justifyContent: 'space-between' }}>
                    <strong style={{ fontSize: 13 }}>Platform Alerts ({notifications.length})</strong>
                    <button type="button" className="sa-btn" style={{ minHeight: 28, padding: '2px 8px', fontSize: 12 }} onClick={() => setNotifOpen(false)}>
                      Close
                    </button>
                  </div>
                  {notifError && (
                    <div className="sa-banner error" role="alert" style={{ marginTop: 8 }}>
                      {formatApiError(notifError, 'Failed to load alerts.')}
                    </div>
                  )}
                  {!notifError && notifications.length === 0 ? (
                    <div className="sa-muted" style={{ marginTop: 8 }}>No active alerts — all systems nominal.</div>
                  ) : (
                    notifications.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        className="sa-pop-item"
                        onClick={() =>
                          navigateToResult(
                            n.category === 'crash' ? 'crashes' : n.targetTab,
                            n.schoolId,
                            n.targetTab === 'schools',
                          )
                        }
                      >
                        <div>
                          <span className={`sa-badge ${statusTone(n.severity === 'danger' ? 'critical' : n.severity === 'warn' ? 'warn' : 'active')}`}>
                            {n.category}
                          </span>{' '}
                          <strong>{n.title}</strong>
                        </div>
                        <div className="sa-muted">{n.detail}</div>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              className="sa-btn"
              onClick={cycleTheme}
              aria-label={`Switch theme (current: ${theme})`}
            >
              <ThemeIcon size={15} aria-hidden="true" />
              {theme}
            </button>

            <button
              type="button"
              className="sa-btn"
              disabled={loggingOut}
              onClick={() => logoutPlatform()}
            >
              <LogOut size={15} aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </header>

        <main className="sa-main" style={{ width: '100%' }}>
          {children}
        </main>
      </div>
    </div>
  );
}
