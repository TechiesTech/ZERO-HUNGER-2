import React, { useState } from 'react';
import { Outlet, NavLink, useLocation } from 'react-router-dom';
import { LayoutDashboard, UtensilsCrossed, ShoppingBag, Bike, LogOut, ChefHat } from 'lucide-react';
import { useAuth } from '@core/auth/useAuth';
import { ConfirmDialog } from '@core/ui/ConfirmDialog';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
}

const ADMIN_NAV_ITEMS: NavItem[] = [
  { to: '/admin/dashboard', label: 'Dashboard', icon: <LayoutDashboard size={18} /> },
  { to: '/admin/meals',     label: 'Meals',     icon: <UtensilsCrossed size={18} /> },
  { to: '/admin/orders',    label: 'Orders',    icon: <ShoppingBag size={18} /> },
  { to: '/admin/riders',    label: 'Riders',    icon: <Bike size={18} /> },
  { to: '/admin/kitchens',  label: 'Kitchens',  icon: <ChefHat size={18} /> },
];

export function AdminLayout(): React.ReactElement {
  const { pathname } = useLocation();
  const { user, logout } = useAuth();
  const [isLogoutDialogOpen, setIsLogoutDialogOpen] = useState(false);
  const role = user?.role || 'admin';
  const navItems = ADMIN_NAV_ITEMS;
  const currentPage = navItems.find((n) => pathname.startsWith(n.to))?.label ?? 'Dashboard';

  const confirmLogout = async () => {
    setIsLogoutDialogOpen(false);
    await logout();
  };

  return (
    <div className="flex h-screen overflow-hidden bg-[#080808]">
      {/* ── Sidebar ── */}
      <aside className="w-56 flex-shrink-0 flex flex-col bg-[#0D1719] border-r border-white/8 sticky top-0 h-screen">
        {/* Logo / brand mark */}
        <div className="border-b border-white/8 p-6">
          <div className="flex items-center gap-3">
            <img
              src="/image/Logo.png"
              alt="Zero Hunger"
              className="h-11 w-11 shrink-0 object-contain"
            />
            <div>
              <span className="block text-base font-bold tracking-wider uppercase text-white">
                Zero<span className="text-[#49E619]">Hunger</span>
              </span>
              <span className="block text-[10px] font-semibold tracking-widest uppercase text-[#49E619]">
                Admin
              </span>
            </div>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 py-4 px-3 space-y-1">
          {navItems.map(({ to, label, icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                [
                  'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors duration-150',
                  isActive
                    ? 'bg-[#122023] text-[#49E619]'
                    : 'text-white/60 hover:text-white hover:bg-white/5',
                ].join(' ')
              }
            >
              {icon}
              {label}
            </NavLink>
          ))}
        </nav>

        {/* Footer note */}
        <div className="px-5 py-4 border-t border-white/8">
          <p className="text-[11px] text-white/25 leading-relaxed">
            Zero Hunger v0.1
          </p>
        </div>
      </aside>

      {/* ── Main content area ── */}
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {/* Top bar */}
        <header className="h-16 shrink-0 flex items-center justify-between px-8 border-b border-white/8 bg-[#080808]/80 backdrop-blur-sm sticky top-0 z-10">
          <div className="flex items-center gap-2 text-sm text-white/40 font-medium">
            <span className="text-white/20 capitalize">{role}</span>
            <span className="text-white/15">/</span>
            <span className="text-white/60">{currentPage}</span>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-white text-sm font-medium">{user?.name || 'Admin'}</p>
              <p className="text-white/40 text-xs">{user?.email || ''}</p>
            </div>
            <div className="w-8 h-8 rounded-full bg-[#122023] border border-[#49E619]/30 flex items-center justify-center text-[#49E619] text-xs font-bold">
              {user?.name?.charAt(0).toUpperCase() || 'A'}
            </div>
            <button
              onClick={() => setIsLogoutDialogOpen(true)}
              className="p-2 rounded-lg text-white/60 hover:text-white hover:bg-white/5 transition-colors"
              title="Logout"
            >
              <LogOut size={18} />
            </button>
          </div>
        </header>

        {/* Page content — rendered by child routes */}
        <div className="flex-1 px-8 pt-5 pb-8">
          <Outlet />
        </div>
      </main>
      {isLogoutDialogOpen && (
        <ConfirmDialog
          title="Log out?"
          message="Are you sure you want to log out of your admin account?"
          confirmLabel="Log out"
          onCancel={() => setIsLogoutDialogOpen(false)}
          onConfirm={confirmLogout}
        />
      )}
    </div>
  );
}
