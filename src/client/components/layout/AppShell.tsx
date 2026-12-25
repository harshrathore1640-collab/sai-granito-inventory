import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { useQuery } from '@tanstack/react-query';
import {
  LayoutDashboard,
  Gem,
  Layers,
  PackagePlus,
  PackageMinus,
  BookmarkCheck,
  BadgeCheck,
  Warehouse,
  History,
  BarChart3,
  Users,
  Settings,
  Search,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  AlertTriangle,
  LogOut,
  User as UserIcon,
  ChevronDown,
  Radio,
} from 'lucide-react';
import { useAuth } from '@/client/hooks/use-auth';
import { useLiveSync } from '@/client/hooks/use-live-sync';
import { apiFetch } from '@/client/lib/api';
import { cn } from '@/client/lib/utils';
import { GlobalSearch } from './GlobalSearch';
import { NotificationBell } from './NotificationBell';
import { Button, Input, Label, Modal } from '@/client/components/ui/primitives';
import { useToast } from '@/client/hooks/use-toast';

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
  badgeKey?: 'holds' | 'lowStock';
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', to: '/', icon: LayoutDashboard },
  { label: 'Materials', to: '/materials', icon: Gem },
  { label: 'Lots & Slabs', to: '/lots', icon: Layers },
  { label: 'Stock In', to: '/stock-in', icon: PackagePlus, adminOnly: true },
  { label: 'Stock Out', to: '/stock-out', icon: PackageMinus },
  { label: 'Hold / Reserved', to: '/holds', icon: BookmarkCheck, badgeKey: 'holds' },
  { label: 'Sold Stock', to: '/sold', icon: BadgeCheck },
  { label: 'Warehouses', to: '/warehouses', icon: Warehouse },
  { label: 'Activity History', to: '/activity', icon: History },
  { label: 'Reports & Analytics', to: '/reports', icon: BarChart3, adminOnly: true },
  { label: 'User Management', to: '/users', icon: Users, adminOnly: true },
  { label: 'Settings', to: '/settings', icon: Settings, adminOnly: true },
];

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Stock Inventory',
  '/materials': 'Materials Catalog',
  '/lots': 'Lots & Slabs',
  '/stock-in': 'Stock In & Bulk Import',
  '/stock-out': 'Stock Out & Dispatch',
  '/holds': 'Hold / Reserved Stock',
  '/sold': 'Sold Stock Ledger',
  '/warehouses': 'Warehouses & Yard Map',
  '/activity': 'Activity History',
  '/reports': 'Reports & Analytics',
  '/users': 'User Management',
  '/settings': 'System Settings',
};

export function AppShell() {
  const { user, isAdmin, logout, refreshUser } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileName, setProfileName] = useState(user?.name ?? '');
  const [profilePhone, setProfilePhone] = useState(user?.phone ?? '');
  const [savingProfile, setSavingProfile] = useState(false);

  const sync = useLiveSync(Boolean(user));

  const { data: badgeData } = useQuery({
    queryKey: ['sidebar-badges'],
    queryFn: () =>
      apiFetch<{
        kpis: { lowStockLots: number; outOfStockLots: number; activeHoldsCount: number };
      }>('/api/dashboard?range=7d'),
    enabled: Boolean(user),
    staleTime: 30_000,
  });

  const alertTotal =
    (badgeData?.kpis.lowStockLots ?? 0) + (badgeData?.kpis.outOfStockLots ?? 0);
  const holdsTotal = badgeData?.kpis.activeHoldsCount ?? 0;

  const visibleNav = NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);
  const pageTitle =
    ROUTE_TITLES[location.pathname] ??
    (location.pathname.startsWith('/materials/')
      ? 'Material Details'
      : location.pathname.startsWith('/lots/')
        ? 'Lot Specifications'
        : 'Sai Granito Inventory');

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name: profileName, phone: profilePhone }),
      });
      await refreshUser();
      setProfileOpen(false);
      toast({ title: 'Profile updated', variant: 'success' });
    } catch (err) {
      toast({
        title: 'Failed to update profile',
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex h-full flex-col bg-white">
      {/* Brand header */}
      <div className="flex h-16 items-center justify-between border-b border-slate-100 px-4">
        <button
          type="button"
          onClick={() => {
            navigate('/');
            setMobileOpen(false);
          }}
          className="flex items-center gap-2.5 text-left"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 2L3 7v10l9 5 9-5V7l-9-5z" />
              <path d="M3 7l9 5 9-5" />
              <path d="M12 12v10" />
            </svg>
          </div>
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <div className="truncate text-sm font-bold tracking-tight text-slate-900">
                Sai Granito
              </div>
              <div className="truncate text-[10px] font-medium tracking-wider text-slate-400 uppercase">
                Natural Stone
              </div>
            </div>
          )}
        </button>

        {!isMobile ? (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="hidden lg:flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Quick Alerts link (Binlo style) */}
      <div className="px-3 pt-3">
        <button
          type="button"
          onClick={() => {
            navigate('/lots?status=low_stock');
            setMobileOpen(false);
          }}
          className={cn(
            'flex w-full items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-amber-50/60 hover:border-amber-200',
            collapsed && !isMobile && 'justify-center px-0',
          )}
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            {(!collapsed || isMobile) && <span>Alerts</span>}
          </span>
          {(!collapsed || isMobile) && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-amber-800">
              {alertTotal}
            </span>
          )}
        </button>
      </div>

      {/* Navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-4">
        {(!collapsed || isMobile) && (
          <p className="mb-2 px-2.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            Menu
          </p>
        )}
        <nav className="space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const badgeVal =
              item.badgeKey === 'holds' && holdsTotal > 0 ? holdsTotal : null;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex items-center justify-between rounded-xl px-3 py-2 text-[13px] font-medium transition-colors',
                    collapsed && !isMobile && 'justify-center px-0',
                    isActive
                      ? 'bg-blue-50/90 text-blue-700 font-semibold'
                      : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900',
                  )
                }
                title={collapsed && !isMobile ? item.label : undefined}
              >
                {({ isActive }) => (
                  <>
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={cn(
                          'h-4 w-4 shrink-0',
                          isActive ? 'text-blue-600' : 'text-slate-400',
                        )}
                      />
                      {(!collapsed || isMobile) && (
                        <span className="truncate">{item.label}</span>
                      )}
                    </span>
                    {badgeVal !== null && (!collapsed || isMobile) && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-600">
                        {badgeVal}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>
      </div>

      {/* Bottom Sync & Role Card */}
      {(!collapsed || isMobile) && (
        <div className="border-t border-slate-100 p-3">
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <Radio
                  className={cn(
                    'h-3.5 w-3.5',
                    sync.wsStatus === 'connected'
                      ? 'text-emerald-500 animate-pulse'
                      : 'text-amber-500',
                  )}
                />
                {sync.wsStatus === 'connected' ? 'Live WS Sync' : 'Live Sync'}
              </span>
              <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-mono text-slate-500 border border-slate-200">
                {sync.wsStatus === 'connected'
                  ? `${sync.connectedClients} online`
                  : `v${sync.version}`}
              </span>
            </div>
            <p className="mt-1 truncate text-[11px] text-slate-500" title={sync.lastSyncEvent ?? undefined}>
              {isAdmin ? 'Admin Full Access' : 'Salesman · Own Holds & Sales'}
            </p>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F4F6F9]">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden lg:block shrink-0 border-r border-slate-200 bg-white transition-all duration-200',
          collapsed ? 'w-[72px]' : 'w-[244px]',
        )}
      >
        <div className="sticky top-0 h-screen">{renderSidebarContent(false)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] border-r border-slate-200 bg-white shadow-xl">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Top Header */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <h1 className="truncate text-base font-semibold text-slate-900 sm:text-lg">
              {pageTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            {/* Global Search Trigger */}
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 text-xs text-slate-500 transition-colors hover:border-slate-300 hover:bg-white sm:w-64 md:w-80 justify-between"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                <span className="truncate hidden sm:inline">
                  Search stones, SKUs, or lots...
                </span>
                <span className="sm:hidden">Search</span>
              </span>
              <kbd className="hidden sm:inline-flex rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                Ctrl K
              </kbd>
            </button>

            <NotificationBell />

            {/* User Profile Dropdown */}
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button
                  type="button"
                  className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white py-1 pl-1.5 pr-2.5 text-left transition-colors hover:bg-slate-50 focus:outline-none"
                >
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 text-xs font-semibold text-white">
                    {user?.name?.charAt(0).toUpperCase() ?? 'U'}
                  </div>
                  <div className="hidden md:block leading-tight">
                    <div className="text-xs font-semibold text-slate-900">{user?.name}</div>
                    <div className="text-[11px] capitalize text-slate-500">
                      {user?.role === 'admin' ? 'Administrator' : 'Salesman'}
                    </div>
                  </div>
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                </button>
              </DropdownMenu.Trigger>

              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  align="end"
                  sideOffset={8}
                  className="z-50 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl"
                >
                  <div className="border-b border-slate-100 px-2.5 py-2">
                    <p className="text-xs font-semibold text-slate-900">{user?.name}</p>
                    <p className="truncate text-[11px] text-slate-500">{user?.email}</p>
                  </div>
                  <DropdownMenu.Item
                    onSelect={() => {
                      setProfileName(user?.name ?? '');
                      setProfilePhone(user?.phone ?? '');
                      setProfileOpen(true);
                    }}
                    className="mt-1 flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 outline-none hover:bg-slate-100"
                  >
                    <UserIcon className="h-3.5 w-3.5 text-slate-400" />
                    My Profile
                  </DropdownMenu.Item>
                  {isAdmin && (
                    <DropdownMenu.Item
                      onSelect={() => navigate('/settings')}
                      className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 outline-none hover:bg-slate-100"
                    >
                      <Settings className="h-3.5 w-3.5 text-slate-400" />
                      System Settings
                    </DropdownMenu.Item>
                  )}
                  <DropdownMenu.Separator className="my-1 h-px bg-slate-100" />
                  <DropdownMenu.Item
                    onSelect={async () => {
                      await logout();
                      navigate('/login');
                    }}
                    className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-rose-600 outline-none hover:bg-rose-50"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          </div>
        </header>

        {/* Page Outlet */}
        <main className="mx-auto w-full max-w-[1600px] flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>

      <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} />

      <Modal
        open={profileOpen}
        onOpenChange={setProfileOpen}
        title="My Profile"
        description="Update your display name and contact phone."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div>
            <Label htmlFor="prof-name">Full Name</Label>
            <Input
              id="prof-name"
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="prof-phone">Phone / WhatsApp</Label>
            <Input
              id="prof-phone"
              value={profilePhone}
              onChange={(e) => setProfilePhone(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setProfileOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={savingProfile}>
              {savingProfile ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
