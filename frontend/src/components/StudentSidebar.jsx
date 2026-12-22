import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Sliders,
  Keyboard,
  LogOut,
  GraduationCap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useAccessibility } from '../context/AccessibilityContext';

export default function StudentSidebar() {
  const { user, logout } = useAuth();
  const { openSettings, openHelp } = useAccessibility();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <aside
      aria-label="Student Portal Navigation"
      className="w-full md:w-64 bg-slate-900/90 border-b md:border-b-0 md:border-r border-slate-800 flex flex-col shrink-0"
    >
      {/* Student Portal Header */}
      <div className="p-5 border-b border-slate-800/80 hidden md:block">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
            <GraduationCap className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-white tracking-tight">Student Portal</h2>
            <p className="text-[11px] text-slate-400">Accessible Examinations</p>
          </div>
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="p-3 md:p-4 space-y-1.5 flex flex-row md:flex-col overflow-x-auto md:overflow-x-visible gap-1.5 md:gap-0">
        <NavLink
          to="/student/dashboard"
          end
          className={({ isActive }) =>
            `flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 ${
              isActive
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/80'
            }`
          }
        >
          <LayoutDashboard className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>My Examinations</span>
        </NavLink>

        <button
          type="button"
          onClick={openSettings}
          className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
        >
          <Sliders className="w-4 h-4 shrink-0 text-indigo-400" aria-hidden="true" />
          <span>Accessibility Settings</span>
        </button>

        <button
          type="button"
          onClick={openHelp}
          className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
        >
          <Keyboard className="w-4 h-4 shrink-0 text-cyan-400" aria-hidden="true" />
          <span>Keyboard Shortcuts</span>
        </button>
      </nav>

      {/* Account Footer */}
      <div className="mt-auto p-4 border-t border-slate-800/80 hidden md:block space-y-3">
        {user && (
          <div className="text-xs">
            <p className="font-semibold text-white truncate">{user.name}</p>
            <p className="text-[11px] text-slate-400 truncate">{user.email}</p>
          </div>
        )}
        <button
          type="button"
          onClick={handleLogout}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-rose-400 hover:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 transition-colors focus-visible:outline-2 focus-visible:outline-rose-500"
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </div>
    </aside>
  );
}
