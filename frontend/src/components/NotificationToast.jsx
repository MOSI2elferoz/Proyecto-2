import { useNotifications } from '../context/NotificationsContext';
import { useEffect } from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';

export default function NotificationToast() {
  const { toast, dismissToast } = useNotifications();

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => dismissToast(), 5000);
    return () => clearTimeout(t);
  }, [toast, dismissToast]);

  if (!toast) return null;

  const isDelete = toast.type?.endsWith('deleted');
  const Icon = isDelete ? AlertCircle : CheckCircle2;
  const color = isDelete ? '#f87171' : '#34d399';

  return (
    <div className="notif-toast glass-panel" style={{ borderLeft: `4px solid ${color}` }}>
      <Icon size={20} color={color} />
      <div className="notif-toast-body">
        <strong>{toast.title}</strong>
        <span>{toast.message}</span>
      </div>
      <button className="btn-close" onClick={dismissToast} aria-label="cerrar"><X size={16} /></button>

      <style>{`
        .notif-toast {
          position: fixed;
          top: 20px;
          right: 20px;
          display: flex;
          align-items: center;
          gap: 0.7rem;
          padding: 0.8rem 1rem;
          min-width: 320px;
          max-width: 420px;
          z-index: 9999;
          animation: slideIn 0.25s ease-out;
          background: rgba(30, 41, 59, 0.95);
        }
        .notif-toast-body { display: flex; flex-direction: column; flex: 1; color: var(--fg-0); }
        .notif-toast-body strong { font-size: 0.9rem; }
        .notif-toast-body span { font-size: 0.85rem; color: var(--fg-1); }
        @keyframes slideIn {
          from { transform: translateX(120%); opacity: 0; }
          to { transform: translateX(0); opacity: 1; }
        }
      `}</style>
    </div>
  );
}
