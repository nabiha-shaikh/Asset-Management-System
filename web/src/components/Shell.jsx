import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { api, setToken } from '../api.js';
import { Icon } from './ui.jsx';
import { EQUIPMENT_SECTIONS } from '../lib/equipmentSections.js';

/* ========================================================================== */
/* Navigation definition — mirrors the original menu, one route per screen     */
/* ========================================================================== */
export const NAV = [
  { path: '/', label: 'Overview', icon: Icon.home, single: true, group: 'Overview' },
  {
    id: 'master', label: 'Master data', icon: Icon.master,
    items: [
      { path: '/master/asset-types', label: 'Asset types', code: 'MD-01' },
      { path: '/master/authorities', label: 'Approving authority', code: 'MD-02' },
      { path: '/master/vendors', label: 'Vendors', code: 'MD-03' },
      { path: '/master/employees', label: 'Employee directory', code: 'MD-05' },
      { path: '/master/businesses', label: 'Businesses', code: 'MD-06' },
    ],
  },
  {
    id: 'admin', label: 'Administration', icon: Icon.master, adminOnly: true,
    items: [
      { path: '/users', label: 'Portal users', code: 'AD-01' },
    ],
  },
  {
    id: 'trans', label: 'Transactions', icon: Icon.trans,
    items: [
      { path: '/transactions/register', label: 'Register an asset', code: 'TX-01' },
      { path: '/transactions/activity', label: 'Repair, sell or scrap', code: 'TX-02' },
      { path: '/transactions/movement', label: 'Move an asset', code: 'TX-03' },
      { path: '/transactions/disposal', label: 'Dispose of an asset', code: 'TX-04' },
      { path: '/labels', label: 'Print QR labels', code: 'TX-05' },
    ],
  },
  {
    id: 'reports', label: 'Reports', icon: Icon.report,
    items: [
      { path: '/reports/category', label: 'Asset category', code: 'RP-01' },
      { path: '/reports/summary', label: 'Asset management', code: 'RP-02' },
      { path: '/reports/master', label: 'Asset master', code: 'RP-03' },
      { path: '/reports/movement', label: 'Asset movement', code: 'RP-04' },
      { path: '/reports/activity', label: 'Repair / sell / scrap', code: 'RP-05' },
      { path: '/reports/disposal', label: 'Disposal', code: 'RP-06' },
      { path: '/reports/detail', label: 'Asset master detail', code: 'RP-07' },
      { path: '/reports/vendors', label: 'Vendor list', code: 'RP-08' },
    ],
  },
];

const ROUTE_META = {};
for (const g of NAV) {
  if (g.single) ROUTE_META[g.path] = { group: g.group, label: g.label, code: '' };
  else for (const i of g.items) ROUTE_META[i.path] = { group: g.label, label: i.label, code: i.code };
}

const EQUIPMENT_NAV = [
  ...EQUIPMENT_SECTIONS.filter((section) => !section.group).map((section) => ({
    path: section.path,
    label: section.label,
    icon: Icon.master,
    single: true,
    group: 'Equipment detail',
  })),
  {
    id: 'equipment-telecommunication',
    label: 'Telcommunication',
    icon: Icon.trans,
    items: EQUIPMENT_SECTIONS.filter((section) => section.group).map((section) => ({
      path: section.path,
      label: section.label,
      code: '',
    })),
  },
  {
    path: '/equipment/settings',
    label: 'Settings',
    icon: Icon.settings,
    single: true,
    group: 'Equipment detail',
    adminOnly: true,
  },
];

const EQUIPMENT_ROUTE_META = Object.fromEntries(EQUIPMENT_SECTIONS.map((section) => [
  section.path,
  { group: section.group || 'Equipment detail', label: section.label, code: '' },
]));
EQUIPMENT_ROUTE_META['/equipment/settings'] = { group: 'Equipment detail', label: 'Settings', code: '' };

/* ========================================================================== */
/* Contexts                                                                    */
/* ========================================================================== */
const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

const ScopeContext = createContext({ business: '', setBusiness: () => { } });
export const useScope = () => useContext(ScopeContext);

/**
 * Master data changes rarely but is needed by nearly every dropdown, so it is
 * fetched once and shared. `reload` is called after any master record is
 * created, which is what makes a new vendor appear in the entry form without a
 * page refresh.
 */
const RefContext = createContext({});
export const useReference = () => useContext(RefContext);

export function ReferenceProvider({ children }) {
  const [data, setData] = useState({
    businesses: [], assetTypes: [], authorities: [], vendors: [], stations: [], employees: [],
  });
  const [ready, setReady] = useState(false);

  const reload = useCallback(async () => {
    const [businesses, assetTypes, authorities, vendors, stations, employees] = await Promise.all([
      api.get('/master/businesses'),
      api.get('/master/asset-types'),
      api.get('/master/authorities'),
      api.get('/master/vendors'),
      api.get('/master/stations'),
      api.get('/master/employees'),
    ]);
    setData({ businesses, assetTypes, authorities, vendors, stations, employees });
    setReady(true);
  }, []);

  useEffect(() => { reload().catch(() => setReady(true)); }, [reload]);

  const value = useMemo(() => {
    const byId = (list) => Object.fromEntries(list.map((x) => [x.id, x]));
    return {
      ...data,
      ready,
      reload,
      businessById: byId(data.businesses),
      typeById: byId(data.assetTypes),
      stationById: byId(data.stations),
      employeeById: byId(data.employees),
      vendorById: byId(data.vendors),
      // Option lists, shaped for the Form component
      opt: {
        businesses: data.businesses.map((b) => ({ value: b.id, label: b.name })),
        assetTypes: data.assetTypes.map((t) => ({ value: t.id, label: `${t.name} (${t.code})` })),
        authorities: data.authorities.map((a) => ({ value: a.id, label: `${a.name} · ${a.title}` })),
        vendors: data.vendors.map((v) => ({ value: v.id, label: v.name })),
        stations: data.stations.map((s) => ({ value: s.id, label: s.name })),
        employees: data.employees.map((e) => ({
          value: e.id,
          label: e.empCode ? `${e.empCode} · ${e.name} · ${e.dept}` : `${e.name} · ${e.dept}`,
        })),
      },
    };
  }, [data, ready, reload]);

  return <RefContext.Provider value={value}>{children}</RefContext.Provider>;
}

/* ========================================================================== */
/* Shell                                                                       */
/* ========================================================================== */
export function Shell({ user, onSignOut }) {
  const location = useLocation();
  const navigate = useNavigate();
  const ref = useReference();
  const isEquipmentPortal = location.pathname.startsWith('/equipment/');
  const canUseEquipment = user?.role === 'ADMIN' || user?.role === 'CONTROLLER';

  const [railOpen, setRailOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [openGroups, setOpenGroups] = useState({});
  const [business, setBusiness] = useState('');
  const [query, setQuery] = useState('');
  const [theme, setTheme] = useState(() => localStorage.getItem('asset-register-theme') || 'light');
  const [bizOpen, setBizOpen] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('asset-register-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (isEquipmentPortal) setBusiness('');
  }, [isEquipmentPortal]);

  // Keep the group holding the current route expanded.
  useEffect(() => {
    const owner = NAV.find((g) => !g.single && g.items.some((i) => i.path === location.pathname));
    if (owner) setOpenGroups((cur) => ({ ...cur, [owner.id]: true }));
    const equipmentSection = EQUIPMENT_SECTIONS.find((section) => section.path === location.pathname);
    if (equipmentSection?.group) {
      setOpenGroups((cur) => ({ ...cur, 'equipment-telecommunication': true }));
    }
    setRailOpen(false);
    setQuery('');
    setBizOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (e) => {
      const tag = document.activeElement?.tagName;
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) {
        e.preventDefault();
        document.getElementById(isEquipmentPortal ? 'equipmentRecordsSearch' : 'globalSearch')?.focus();
      }
      if (e.key === 'Escape') setQuery('');
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isEquipmentPortal]);

  const meta = (isEquipmentPortal ? EQUIPMENT_ROUTE_META : ROUTE_META)[location.pathname] || {};

  // The company whose branding the shell is currently wearing. Null means the
  // scope switch is on "All businesses", so the register's own mark is shown.
  const activeBiz = business ? ref.businessById?.[business] : null;
  const scopeValue = useMemo(() => ({
    business,
    setBusiness,
    label: business ? ref.businessById?.[business]?.short : null,
  }), [business, ref.businessById]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const hits = [];
    for (const v of ref.vendors || []) {
      if (v.name.toLowerCase().includes(q)) hits.push({ title: v.name, sub: `Vendor · ${v.contact}`, to: '/reports/vendors' });
    }
    for (const s of ref.stations || []) {
      if (s.name.toLowerCase().includes(q)) hits.push({ title: s.name, sub: `Station · ${s.city}`, to: '/reports/stations' });
    }
    for (const e of ref.employees || []) {
      if (
        e.name.toLowerCase().includes(q) ||
        e.email?.toLowerCase().includes(q) ||
        e.empCode?.toLowerCase().includes(q)
      ) {
        const pages = ['Employee directory'];
        if (e.assetCount > 0) {
          pages.push('Register an asset', 'Asset details', 'Print QR labels', 'Asset master', 'Asset master detail');
        }
        if (e.liveAssetCount > 0 || e.movementCount > 0) pages.push('Move an asset');
        if (e.movementCount > 0) pages.push('Asset movement');
        if (e.hasUserAccount && user?.role === 'ADMIN') pages.push('Portal users');

        hits.push({ title: e.name, pages, to: '/master/employees' });
      }
    }
    for (const [path, m] of Object.entries({ ...ROUTE_META, ...EQUIPMENT_ROUTE_META })) {
      if (m.label.toLowerCase().includes(q)) hits.push({ title: m.label, sub: `${m.group}${m.code ? ' · ' + m.code : ''}`, to: path });
    }
    return hits.slice(0, 10);
  }, [query, ref.vendors, ref.stations, ref.employees, user?.role]);

  const initials = (user?.name || '?')
    .split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();

  return (
    <ScopeContext.Provider value={scopeValue}>
      <div className={'app' + (sidebarCollapsed ? ' sidebar-collapsed' : '')}>
        <aside id="appSidebar" className={'rail' + (railOpen ? ' open' : '')}>
          <div className="rail-brand">
            {activeBiz?.logo
  ? <img className="brand-logo" src={activeBiz.logo} alt="" />
  : activeBiz
    ? <div className="brand-mark">{(activeBiz.short || '?').slice(0, 2)}</div>
    : <img className="brand-logo" src="/brand-logo.png" alt="" />}
            <div className="brand-txt">
              <strong>{activeBiz ? activeBiz.name : 'Asset Management System'}</strong>
              <span>{activeBiz ? activeBiz.short : 'Xperts Global & Corporation'}</span>
            </div>
            {/* Collapse button sits beside the brand while the sidebar is open. */}
            <button
              className="icon-btn rail-collapse"
              type="button"
              aria-controls="appSidebar"
              aria-label="Hide sidebar"
              aria-expanded={!sidebarCollapsed}
              title="Hide sidebar"
              onClick={() => setSidebarCollapsed(true)}
            >
              <Icon.chev style={{ transform: 'rotate(180deg)' }} />
            </button>
          </div>

          {/* The two portals. The menu below changes with the one that is open. */}
          <div className="rail-portals">
            <NavLink
              to="/"
              className={() => 'rail-group-head rail-portal' + (!isEquipmentPortal ? ' active' : '')}
            >
              <Icon.box width={15} height={15} /><span>Company asset</span>
            </NavLink>
            {canUseEquipment && (
              <NavLink
                to="/equipment/employee-detail"
                className={() => 'rail-group-head rail-portal' + (isEquipmentPortal ? ' active' : '')}
              >
                <Icon.lock /><span>Credentials</span>
              </NavLink>
            )}
          </div>

          <nav className="rail-scroll">
            {(isEquipmentPortal && canUseEquipment
              ? EQUIPMENT_NAV.filter((g) => !g.adminOnly || user?.role === 'ADMIN')
              : NAV.filter((g) => !g.adminOnly || user?.role === 'ADMIN')).map((g) =>
              g.single ? (
                <NavLink
                  key={g.path} to={g.path} end
                  className={({ isActive }) => 'rail-group-head' + (isActive ? ' active' : '')}
                >
                  <g.icon /><span>{g.label}</span>
                </NavLink>
              ) : (
                <div className={'rail-group' + (openGroups[g.id] ? ' open' : '')} key={g.id}>
                  <button
                    type="button" className="rail-group-head"
                    aria-expanded={!!openGroups[g.id]}
                    onClick={() => setOpenGroups((cur) => ({ ...cur, [g.id]: !cur[g.id] }))}
                  >
                    <g.icon /><span>{g.label}</span><Icon.chev />
                  </button>
                  <div className="rail-items">
                    <div className="rail-items-inner">
                      {g.items.map((i) => (
                        <NavLink
                          key={i.path} to={i.path}
                          className={({ isActive }) => 'rail-link' + (isActive ? ' active' : '')}
                        >
                          <span>{i.label}</span>
                          <span className="code">{i.code}</span>
                        </NavLink>
                      ))}
                    </div>
                  </div>
                </div>
              )
            )}
          </nav>

          <div className="rail-theme">
            <span className="rail-theme-label">Theme</span>
            <button
              className="rail-theme-button"
              type="button"
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            >
              <Icon.sun />
              <span>{theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}</span>
            </button>
          </div>

          <div className="rail-foot">
            <div className="avatar">{initials}</div>
            <div className="who">
              <b>{user?.name}</b>
              <span>{titleForRole(user?.role)}</span>
            </div>
            <button className="icon-btn" title="Sign out" aria-label="Sign out" onClick={onSignOut}>
              <Icon.out />
            </button>
          </div>
        </aside>

        <div className={'scrim' + (railOpen ? ' on' : '')} onClick={() => setRailOpen(false)} />

        <div className="main">
          <header className="topbar">
            {/* Once the sidebar is hidden, the button to bring it back sits in the top bar. */}
            {sidebarCollapsed && (
              <button
                className="icon-btn sidebar-toggle"
                type="button"
                aria-controls="appSidebar"
                aria-label="Show sidebar"
                aria-expanded={false}
                title="Show sidebar"
                onClick={() => setSidebarCollapsed(false)}
              >
                <Icon.chev />
              </button>
            )}
            <button className="icon-btn rail-toggle" aria-label="Open menu" onClick={() => setRailOpen(true)}>
              <Icon.menu />
            </button>

            <div className="crumb">
              <span>{meta.group}</span>
              <span className="sep">/</span>
              <b>{meta.label}</b>
              {meta.code && (
                <span className="mono" style={{ fontSize: 10.5, color: 'var(--ink-3)', marginLeft: 4 }}>{meta.code}</span>
              )}
            </div>

            <div className="topbar-spacer" />

            {!isEquipmentPortal && (
              <div className="search">
                <Icon.search />
                <input
                  id="globalSearch" type="search" autoComplete="off"
                  placeholder="Find an asset, employee, vendor or code"
                  value={query} onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && query.trim().length >= 2) {
                      navigate(`/reports/master?q=${encodeURIComponent(query.trim())}`);
                      setQuery('');
                    }
                  }}
                />
                <kbd>/</kbd>
                {query.trim().length >= 2 && (
                  <div className="sr-results">
                    {results.length ? (
                      results.map((r, i) => (
                        <div key={i} className="sr-item" onMouseDown={() => { navigate(r.to); setQuery(''); }}>
                          <div>
                            <div className="t">{r.title}</div>
                            <div className="s">{r.pages ? r.pages.join(' · ') : r.sub}</div>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="sr-empty">
                        Nothing matches “{query}”. Press Enter to search the asset master.
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {!isEquipmentPortal && (
            <div style={{ position: 'relative' }}>
              <button className="biz-switch" onClick={() => setBizOpen((o) => !o)} aria-expanded={bizOpen} title="Show data for one business">
                {activeBiz?.logo
                  ? <img className="biz-logo" src={activeBiz.logo} alt="" />
                  : <span className="dot" />}
                <span>{activeBiz ? `${activeBiz.name} ${activeBiz.short}` : 'All businesses'}</span>
                <Icon.chev style={{ transform: bizOpen ? 'rotate(-90deg)' : 'rotate(90deg)' }} />
              </button>

              {bizOpen && (
                <>
                  {/* Full-screen catcher, so clicking anywhere else closes the menu. */}
                  <div style={{ position: 'fixed', inset: 0, zIndex: 70 }} onClick={() => setBizOpen(false)} />
                  <div className="sr-results" style={{ left: 'auto', right: 0, top: 40, width: 268, zIndex: 80 }}>
                    {[{ id: '', name: 'All businesses', short: '' }, ...(ref.businesses || [])].map((b) => {
                      const selected = business === b.id;
                      return (
                        <div
                          key={b.id || 'all'}
                          className="sr-item"
                          onClick={() => { setBusiness(b.id); setBizOpen(false); }}
                          style={selected ? { background: 'var(--surface-2)' } : undefined}
                        >
                          <div>
                            <div className="t" style={{ fontWeight: selected ? 600 : 500 }}>
                              {b.name}{b.short ? ` ${b.short}` : ''}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
            )}

          </header>

          <main className="page">
            <div className="view-enter" key={location.pathname}>
              <Outlet />
            </div>
          </main>
        </div>
      </div >
    </ScopeContext.Provider >
  );
}

const titleForRole = (role) =>
  ({ ADMIN: 'Administrator', CONTROLLER: 'Asset controller', VIEWER: 'Read only' }[role] || 'User');

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    api.me().then(setUser).catch(() => setUser(null)).finally(() => setChecking(false));
  }, []);

    const signIn = useCallback(
    (email, password) => api.login(email, password),
    []
  );

  const verifySignIn = useCallback(async (challengeId, code) => {
    const { token, user: signedInUser } = await api.post('/auth/verify-2fa', {
      challengeId,
      code,
    });

    // Save the login only after both the password and email code are correct.
    setToken(token);
    setUser(signedInUser);
    return signedInUser;
  }, []);

  const signOut = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, checking, signIn, verifySignIn, signOut }), [user, checking, signIn, verifySignIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}