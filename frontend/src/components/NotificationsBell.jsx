import { useState, useEffect, useRef } from 'react';
import { Bell, Wifi, WifiOff } from 'lucide-react';
import { useNotifications } from '../context/NotificationsContext';

export default function NotificationsBell() {
  const { notifications, connected, unreadCount, markAllRead, clearAll, sendPing } = useNotifications();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    function onClickOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  return (
    <div className="notif-bell-wrapper" ref={ref}>
      <button
        className={`notif-bell ${unreadCount > 0 ? 'has-unread' : ''}`}
        onClick={() => { setOpen((o) => !o); if (!open) markAllRead(); }}
        title={connected ? 'Conectado' : 'Desconectado'}
      >
        {connected ? <Wifi size={16} /> : <WifiOff size={16} />}
        <Bell size={16} />
        {unreadCount > 0 && <span className="notif-badge">{unreadCount}</span>}
      </button>

      {open && (
        <div className="notif-panel glass-panel">
          <div className="notif-panel-header">
            <strong>Notificaciones</strong>
            <div style={{ display: 'flex', gap: '0.6rem' }}>
              <button className="btn-link" onClick={sendPing} title="Ping test">Ping</button>
              <button className="btn-link" onClick={clearAll}>Limpiar</button>
            </div>
          </div>
          <div className="notif-list">
            {notifications.length === 0 && (
              <div className="notif-empty">Sin notificaciones aun.</div>
            )}
            {notifications.map((n) => (
              <div key={n.id} className={`notif-item notif-${n.type}`}>
                <div className="notif-item-title">{n.title}</div>
                <div className="notif-item-msg">{n.message}</div>
                <div className="notif-item-time">{new Date(n.at).toLocaleTimeString()}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      <style>{`
        .notif-bell-wrapper { position: relative; }
        .notif-bell {
          position: relative;
          display: inline-flex;
          align-items: center;
          gap: 0.4rem;
          background: rgba(255,255,255,0.06);
          border: 1px solid rgba(255,255,255,0.12);
          color: inherit;
          padding: 0.4rem 0.65rem;
          border-radius: 8px;
          cursor: pointer;
        }
        .notif-bell.has-unread { border-color: #f59e0b; }
        .notif-badge {
          position: absolute;
          top: -6px;
          right: -6px;
          background: #ef4444;
          color: white;
          border-radius: 999px;
          font-size: 0.7rem;
          min-width: 18px;
          height: 18px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          padding: 0 4px;
        }
        .notif-panel {
          position: absolute;
          top: 110%;
          right: 0;
          width: 340px;
          max-height: 460px;
          z-index: 100;
          padding: 0.5rem;
          overflow: hidden;
          display: flex;
          flex-direction: column;
        }
        .notif-panel-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 0.4rem 0.6rem;
          border-bottom: 1px solid rgba(255,255,255,0.08);
          color: var(--fg-0);
        }
        .btn-link {
          background: none;
          border: none;
          color: #60a5fa;
          cursor: pointer;
          font-size: 0.8rem;
          padding: 0;
        }
        .notif-list { overflow-y: auto; flex: 1; }
        .notif-empty { padding: 1rem; color: #94a3b8; font-size: 0.85rem; text-align: center; }
        .notif-item {
          padding: 0.6rem 0.8rem;
          border-bottom: 1px solid rgba(255,255,255,0.05);
          font-size: 0.85rem;
        }
        .notif-item-title { font-weight: 600; }
        .notif-item-msg { color: #cbd5e1; margin: 0.2rem 0; }
        .notif-item-time { color: #64748b; font-size: 0.7rem; }
        .notif-task.created .notif-item-title { color: #34d399; }
        .notif-task.updated .notif-item-title { color: #60a5fa; }
        .notif-task.deleted .notif-item-title { color: #f87171; }
        .notif-project.created .notif-item-title { color: #34d399; }
        .notif-project.updated .notif-item-title { color: #60a5fa; }
        .notif-project.deleted .notif-item-title { color: #f87171; }
      `}</style>
    </div>
  );
}
