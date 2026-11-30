import React, { useState } from 'react';
import { apiFetch } from '../api';
import { toast, aviso, confirmar } from '../utils/notify';

const VACIO = { nombre: '', tallerId: '', jefeId: '', miembros: [] };

export const EquiposView = ({ equipos, mecanicos, talleres }) => {
  const [form, setForm] = useState(VACIO);
  const [editando, setEditando] = useState(null);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const recargar = () => window.dispatchEvent(new Event('taller:reload'));
  const activos = mecanicos.filter((m) => m.activo);

  const toggleMiembro = (id) =>
    setForm((f) => ({
      ...f,
      miembros: f.miembros.includes(id) ? f.miembros.filter((x) => x !== id) : [...f.miembros, id],
    }));

  const handleGuardar = async (e) => {
    e.preventDefault();
    try {
      if (editando) {
        await apiFetch(`/api/equipos/${editando.id}`, { method: 'PUT', body: JSON.stringify(form) });
        toast('Equipo actualizado');
      } else {
        await apiFetch('/api/equipos', { method: 'POST', body: JSON.stringify(form) });
        toast('Equipo creado');
      }
      recargar(); setForm(VACIO); setEditando(null);
    } catch (err) { aviso(err.message, 'error'); }
  };

  return (
    <div className="row g-4">
      <div className="col-lg-4">
        <div className="card shadow-sm">
          <div className="card-header bg-white fw-bold">{editando ? 'Editar equipo' : 'Nuevo equipo'}</div>
          <div className="card-body">
            <form onSubmit={handleGuardar} className="vstack gap-2">
              <input className="form-control" placeholder="Nombre del equipo *" value={form.nombre} onChange={set('nombre')} required />
              <select className="form-select" value={form.tallerId} onChange={set('tallerId')}>
                <option value="">Sucursal (todas)</option>
                {talleres.filter((t) => t.activo).map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
              </select>
              <select className="form-select" value={form.jefeId} onChange={set('jefeId')}>
                <option value="">Jefe de mecánicos (opcional)</option>
                {activos.map((m) => <option key={m.id} value={m.id}>{m.apellido}, {m.nombre}</option>)}
              </select>
              <div className="border rounded p-2">
                <div className="small text-muted mb-1">Miembros del equipo</div>
                <div className="vstack gap-1" style={{ maxHeight: '160px', overflowY: 'auto' }}>
                  {activos.map((m) => (
                    <label key={m.id} className="form-check small">
                      <input type="checkbox" className="form-check-input"
                        checked={form.miembros.includes(m.id)} onChange={() => toggleMiembro(m.id)} />
                      <span className="form-check-label">{m.apellido}, {m.nombre}</span>
                    </label>
                  ))}
                  {activos.length === 0 && <div className="text-muted small">Primero cargá mecánicos.</div>}
                </div>
              </div>
              <div className="d-flex gap-2">
                <button className="btn btn-primary flex-grow-1">{editando ? 'Guardar' : 'Crear equipo'}</button>
                {editando && <button type="button" className="btn btn-outline-secondary" onClick={() => { setEditando(null); setForm(VACIO); }}>Cancelar</button>}
              </div>
            </form>
          </div>
        </div>
      </div>

      <div className="col-lg-8">
        <div className="row g-3">
          {equipos.length === 0 && (
            <div className="col-12"><div className="card shadow-sm"><div className="card-body text-center text-muted py-5">Sin equipos creados</div></div></div>
          )}
          {equipos.map((e) => (
            <div key={e.id} className="col-md-6">
              <div className={`card shadow-sm h-100 ${e.activo ? '' : 'opacity-50'}`}>
                <div className="card-body">
                  <div className="d-flex justify-content-between align-items-start mb-2">
                    <div>
                      <span className="fw-bold"><i className="bi bi-diagram-3 me-2 text-primary"></i>{e.nombre}</span>
                      {e.taller?.nombre && <div className="small text-muted"><i className="bi bi-shop me-1"></i>{e.taller.nombre}</div>}
                    </div>
                    <div className="btn-group btn-group-sm">
                      <button className="btn btn-outline-primary" onClick={() => {
                        setEditando(e);
                        setForm({ nombre: e.nombre, tallerId: e.tallerId || '', jefeId: e.jefeId || '', miembros: (e.miembros || []).map((m) => m.id) });
                      }}><i className="bi bi-pencil"></i></button>
                      <button className="btn btn-outline-danger" onClick={async () => {
                        if (!(await confirmar(`¿Eliminar el equipo "${e.nombre}"?`))) return;
                        try { await apiFetch(`/api/equipos/${e.id}`, { method: 'DELETE' }); toast('Eliminado'); recargar(); }
                        catch (err) { aviso(err.message, 'error'); }
                      }}><i className="bi bi-trash"></i></button>
                    </div>
                  </div>
                  {e.jefe?.nombre && (
                    <div className="small mb-2">
                      <span className="badge bg-warning-subtle text-warning-emphasis">
                        <i className="bi bi-star-fill me-1"></i>Jefe: {e.jefe.nombre}
                      </span>
                    </div>
                  )}
                  <div className="d-flex flex-wrap gap-1">
                    {(e.miembros || []).map((m) => (
                      <span key={m.id} className="badge bg-light text-dark border">{m.nombre}</span>
                    ))}
                    {(e.miembros || []).length === 0 && <span className="small text-muted">Sin miembros</span>}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
