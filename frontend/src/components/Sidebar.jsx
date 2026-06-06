import { NavLink } from 'react-router-dom';
import { LayoutDashboard, FolderKanban, CheckSquare, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import NotificationsBell from './NotificationsBell';

export default function Sidebar() {
  const { user, logout, isAuthenticated } = useAuth();

  return (
    <aside className="sidebar">
      <div className="sidebar-logo">
        <FolderKanban size={28} />
        <span>SyncFlow</span>
      </div>

      <nav className="nav-links">
        <NavLink to="/" className={({isActive}) => `nav-link ${isActive ? 'active' : ''}`}>
          <LayoutDashboard size={20} /> Dashboard
        </NavLink>
        <NavLink to="/projects" className={({isActive}) => `nav-link ${isActive ? 'active' : ''}`}>
          <FolderKanban size={20} /> Proyectos
        </NavLink>
        <NavLink to="/tasks" className={({isActive}) => `nav-link ${isActive ? 'active' : ''}`}>
          <CheckSquare size={20} /> Tareas
        </NavLink>
      </nav>

      {isAuthenticated && (
        <div className="sidebar-footer">
          <div className="sidebar-footer-top">
            <NotificationsBell />
          </div>
          <div className="user-chip">
            <div className="user-avatar">{user?.name?.[0]?.toUpperCase() || '?'}</div>
            <div className="user-info">
              <span className="user-name">{user?.name}</span>
              <span className="user-email">{user?.email}</span>
            </div>
          </div>
          <button className="btn btn-secondary logout-btn" onClick={logout}>
            <LogOut size={16} /> Cerrar sesion
          </button>
        </div>
      )}
    </aside>
  );
}
