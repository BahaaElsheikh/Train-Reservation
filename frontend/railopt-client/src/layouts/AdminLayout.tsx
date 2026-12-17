import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowDownUp,
  BarChart3,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  Compass,
  Gauge,
  History,
  LayoutDashboard,
  LogOut,
  Map,
  MapPin,
  Menu,
  Moon,
  Package,
  Route as RouteIcon,
  Settings,
  Sun,
  Ticket,
  Train,
  Users,
  X,
  BookOpen,
  SlidersHorizontal,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

interface NavGroup {
  label: string;
  items: { to: string; label: string; icon: React.ReactNode; end?: boolean }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    items: [{ to: '/admin', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" />, end: true }],
  },
  {
    label: 'Railway Management',
    items: [
      { to: '/admin/stations', label: 'Stations', icon: <MapPin className="w-4 h-4" /> },
      { to: '/admin/routes', label: 'Routes', icon: <RouteIcon className="w-4 h-4" /> },
      { to: '/admin/trains', label: 'Trains & Seats', icon: <Train className="w-4 h-4" /> },
      { to: '/admin/trips', label: 'Train Trips & Schedules', icon: <CalendarClock className="w-4 h-4" /> },
    ],
  },
  {
    label: 'Operations',
    items: [
      { to: '/admin/bookings', label: 'Bookings', icon: <BookOpen className="w-4 h-4" /> },
      { to: '/admin/tickets', label: 'Tickets', icon: <Ticket className="w-4 h-4" /> },
      { to: '/admin/customers', label: 'Customers / Passengers', icon: <Users className="w-4 h-4" /> },
    ],
  },
  {
    label: 'Analytics & Algorithms',
    items: [
      { to: '/admin/analytics', label: 'Analytics Dashboard', icon: <BarChart3 className="w-4 h-4" /> },
      { to: '/admin/reports/sorting', label: 'Sorting Reports', icon: <ArrowDownUp className="w-4 h-4" /> },
      { to: '/admin/algorithms/selection', label: 'Selection Analysis', icon: <SlidersHorizontal className="w-4 h-4" /> },
      { to: '/admin/algorithms/knapsack', label: 'Knapsack Optimization', icon: <Package className="w-4 h-4" /> },
      { to: '/admin/algorithms/benchmarks', label: 'Benchmarking', icon: <Gauge className="w-4 h-4" /> },
      { to: '/admin/visualization', label: 'Railway Visualization', icon: <Map className="w-4 h-4" /> },
      { to: '/admin/simulation-history', label: 'Simulation History', icon: <History className="w-4 h-4" /> },
    ],
  },
  {
    label: 'Administration',
    items: [
      { to: '/profile', label: 'Profile / Settings', icon: <Settings className="w-4 h-4" /> },
      { to: '/', label: 'Customer Portal', icon: <Compass className="w-4 h-4" /> },
    ],
  },
];

export function AdminLayout() {
  const { user, logout, darkMode, toggleDarkMode } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const toggleGroup = (label: string) =>
    setCollapsed((prev) => ({ ...prev, [label]: !prev[label] }));

  const handleLogout = async () => {
    await logout();
    navigate('/admin/login');
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 h-16 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center">
            <Activity className="w-4 h-4" />
          </div>
          <div>
            <div className="font-bold text-sm tracking-tight text-slate-900 dark:text-white">RailOpt Admin</div>
            <div className="text-[11px] text-slate-500">Enterprise Console</div>
          </div>
        </div>
        <button
          type="button"
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          onClick={() => setMobileOpen(false)}
          aria-label="Close sidebar"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-4" aria-label="Admin navigation">
        {NAV_GROUPS.map((group) => {
          const isCollapsed = Boolean(collapsed[group.label]);
          return (
            <div key={group.label}>
              <button
                type="button"
                onClick={() => toggleGroup(group.label)}
                className="w-full flex items-center justify-between px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
              >
                <span>{group.label}</span>
                {isCollapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
              {!isCollapsed && (
                <div className="mt-1 space-y-0.5">
                  {group.items.map((item) => (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={() => setMobileOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                          isActive
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`
                      }
                    >
                      {item.icon}
                      <span>{item.label}</span>
                    </NavLink>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
        <div className="px-2 py-1 text-xs text-slate-500 dark:text-slate-400 truncate">
          Signed in as <span className="font-medium text-slate-800 dark:text-slate-200">{user?.email}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleDarkMode}
            className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{darkMode ? 'Light' : 'Dark'}</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Logout</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] bg-white dark:bg-slate-900 h-full shadow-xl z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="lg:hidden sticky top-0 z-30 h-14 flex items-center justify-between px-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-bold text-sm">RailOpt Admin</span>
          <button type="button" onClick={toggleDarkMode} className="p-2 rounded-lg text-slate-600 dark:text-slate-300">
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
