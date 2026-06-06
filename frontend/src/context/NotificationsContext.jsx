import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { io } from 'socket.io-client';

const NotificationsContext = createContext(null);

function getSocketURL() {
  if (import.meta.env.VITE_SOCKET_URL) return import.meta.env.VITE_SOCKET_URL;
  if (import.meta.env.PROD) return window.location.origin;
  return 'http://localhost:5000';
}

export function NotificationsProvider({ token, children }) {
  const [notifications, setNotifications] = useState([]);
  const [connected, setConnected] = useState(false);
  const [toast, setToast] = useState(null);
  const socketRef = useRef(null);

  const pushNotification = useCallback((n) => {
    const id = `${n.type}-${n.taskId || n.projectId || Date.now()}-${Date.now()}`;
    const enriched = { id, at: new Date().toISOString(), read: false, ...n };
    setNotifications((prev) => [enriched, ...prev].slice(0, 30));
    setToast(enriched);
    setTimeout(() => setToast((t) => (t?.id === id ? null : t)), 5000);
  }, []);

  useEffect(() => {
    if (!token) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
        setConnected(false);
      }
      return undefined;
    }

    const socket = io(getSocketURL(), {
      path: '/socket.io',
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1000
    });
    socketRef.current = socket;

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', (err) => {
      console.error('[ws] connect_error:', err.message);
      setConnected(false);
    });
    socket.on('hello', (msg) => console.log('[ws] hello:', msg));
    socket.on('project.event', (ev) => {
      pushNotification({
        type: ev.type,
        title: 'Proyecto',
        message: projectEventMessage(ev),
        projectId: ev.projectId,
        raw: ev
      });
    });
    socket.on('task.event', (ev) => {
      pushNotification({
        type: ev.type,
        title: 'Tarea',
        message: taskEventMessage(ev),
        taskId: ev.taskId,
        projectId: ev.projectId,
        raw: ev
      });
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [token, pushNotification]);

  const clearAll = useCallback(() => setNotifications([]), []);
  const markAllRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);
  const dismissToast = useCallback(() => setToast(null), []);
  const sendPing = useCallback(() => {
    if (socketRef.current) socketRef.current.emit('ping:test');
  }, []);

  return (
    <NotificationsContext.Provider value={{
      notifications,
      connected,
      toast,
      clearAll,
      markAllRead,
      dismissToast,
      sendPing,
      unreadCount: notifications.filter(n => !n.read).length
    }}>
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationsContext);
  if (!ctx) throw new Error('useNotifications debe usarse dentro de NotificationsProvider');
  return ctx;
}

function projectEventMessage(ev) {
  switch (ev.type) {
    case 'project.created': return `Nuevo proyecto creado: "${ev.title}"`;
    case 'project.updated': return `Proyecto actualizado: "${ev.title}"`;
    case 'project.deleted': return `Proyecto eliminado (id=${ev.projectId})`;
    default: return ev.type;
  }
}

function taskEventMessage(ev) {
  switch (ev.type) {
    case 'task.created': return `Nueva tarea: "${ev.title}" (${ev.status})`;
    case 'task.updated':
      if (ev.previousStatus && ev.previousStatus !== ev.status) {
        return `Tarea "${ev.title}" -> ${ev.status} (antes: ${ev.previousStatus})`;
      }
      return `Tarea actualizada: "${ev.title}"`;
    case 'task.deleted': return `Tarea eliminada (id=${ev.taskId})`;
    default: return ev.type;
  }
}
