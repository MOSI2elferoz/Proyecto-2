import { useState, useEffect } from 'react';
import { getProjects, getTasks } from '../services/api';

export default function Dashboard() {
  const [stats, setStats] = useState({ projects: 0, tasks: 0 });
  const [cache, setCache] = useState(null);

  useEffect(() => {
    Promise.all([getProjects(), getTasks()]).then(([p, t]) => {
      setStats({ projects: p.data.length, tasks: t.data.length });
      setCache(p.headers['x-cache'] || 'n/a');
    }).catch(err => console.error(err));
  }, []);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Dashboard</h1>
          <p>Resumen de tu actividad reciente.</p>
        </div>
      </div>

      <div className="grid-cards">
        <div className="card glass-panel">
          <h3 className="card-title">Proyectos Activos</h3>
          <p style={{ fontSize: '3rem', fontWeight: 'bold', color: 'var(--primary)', margin: '0.5rem 0' }}>
            {stats.projects}
          </p>
        </div>
        <div className="card glass-panel">
          <h3 className="card-title">Total de Tareas</h3>
          <p style={{ fontSize: '3rem', fontWeight: 'bold', color: 'var(--success)', margin: '0.5rem 0' }}>
            {stats.tasks}
          </p>
        </div>
        <div className="card glass-panel">
          <h3 className="card-title">Cache Redis (Projects)</h3>
          <p style={{ fontSize: '1.4rem', fontWeight: 'bold', color: 'var(--warning)', margin: '0.5rem 0' }}>
            {cache || '-'}
          </p>
          <p style={{ fontSize: '0.8rem', color: 'var(--fg-2)' }}>HIT = cache sirviendo datos, MISS = consulta a SQLite</p>
        </div>
      </div>
    </div>
  );
}
