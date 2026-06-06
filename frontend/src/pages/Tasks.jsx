import { useState, useEffect } from 'react';
import { getTasks, createTask, updateTask, getProjects } from '../services/api';
import { useNotifications } from '../context/NotificationsContext';
import { Plus } from 'lucide-react';

const STATUSES = ['To Do', 'In Progress', 'Done'];

export default function Tasks() {
  const [tasks, setTasks] = useState([]);
  const [projects, setProjects] = useState([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newTask, setNewTask] = useState({ title: '', description: '', status: 'To Do', projectId: '' });
  const { notifications } = useNotifications();

  useEffect(() => {
    fetchTasks();
    fetchProjects();
  }, []);

  useEffect(() => {
    const last = notifications[0];
    if (!last) return;
    if (last.type?.startsWith('task.')) fetchTasks();
    if (last.type?.startsWith('project.')) fetchProjects();
  }, [notifications]);

  const fetchTasks = async () => {
    try {
      const res = await getTasks();
      setTasks(res.data);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchProjects = async () => {
    try {
      const res = await getProjects();
      setProjects(res.data);
    } catch (err) {
      console.error(err);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!newTask.projectId) {
      alert('Selecciona un proyecto');
      return;
    }
    try {
      await createTask({
        ...newTask,
        projectId: parseInt(newTask.projectId, 10)
      });
      setIsModalOpen(false);
      setNewTask({ title: '', description: '', status: 'To Do', projectId: '' });
    } catch (err) {
      console.error(err);
    }
  };

  const handleStatusChange = async (task, newStatus) => {
    try {
      await updateTask(task.id, { status: newStatus });
    } catch (err) {
      console.error(err);
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'To Do': return <span className="badge badge-todo">Por hacer</span>;
      case 'In Progress': return <span className="badge badge-progress">En progreso</span>;
      case 'Done': return <span className="badge badge-done">Completado</span>;
      default: return null;
    }
  };

  const projectTitle = (id) => projects.find(p => p.id === id)?.title || `Proyecto ${id}`;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Tareas</h1>
          <p>Supervisa el progreso del equipo.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setIsModalOpen(true)}>
          <Plus size={18} /> Nueva Tarea
        </button>
      </div>

      <div className="grid-cards">
        {tasks.map(task => (
          <div key={task.id} className="card glass-panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <h3 className="card-title">{task.title}</h3>
              {getStatusBadge(task.status)}
            </div>
            <p>{task.description || 'Sin descripcion'}</p>
            <p style={{ fontSize: '0.8rem', color: 'var(--primary)', marginTop: '0.5rem' }}>
              Proyecto: {projectTitle(task.projectId)}
            </p>
            <div style={{ marginTop: '0.8rem', display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              {STATUSES.filter(s => s !== task.status).map(s => (
                <button
                  key={s}
                  className="btn btn-secondary"
                  style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem' }}
                  onClick={() => handleStatusChange(task, s)}
                >
                  → {s}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className={`modal-backdrop ${isModalOpen ? 'open' : ''}`}>
        <div className="modal-content glass-panel">
          <div className="modal-header">
            <h3>Crear Nueva Tarea</h3>
            <button className="btn-close" onClick={() => setIsModalOpen(false)}>&times;</button>
          </div>
          <form onSubmit={handleCreate}>
            <div className="form-group">
              <label className="form-label">Titulo</label>
              <input
                type="text"
                className="form-control"
                value={newTask.title}
                onChange={e => setNewTask({...newTask, title: e.target.value})}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">Descripcion</label>
              <textarea
                className="form-control"
                rows="3"
                value={newTask.description}
                onChange={e => setNewTask({...newTask, description: e.target.value})}
              ></textarea>
            </div>
            <div className="form-group">
              <label className="form-label">Proyecto</label>
              <select
                className="form-control"
                value={newTask.projectId}
                onChange={e => setNewTask({...newTask, projectId: e.target.value})}
                required
              >
                <option value="">-- Seleccionar Proyecto --</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Estado inicial</label>
              <select
                className="form-control"
                value={newTask.status}
                onChange={e => setNewTask({...newTask, status: e.target.value})}
              >
                {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '1.5rem' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setIsModalOpen(false)}>Cancelar</button>
              <button type="submit" className="btn btn-primary">Guardar</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
