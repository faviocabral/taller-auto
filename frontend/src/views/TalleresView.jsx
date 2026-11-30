import React, { useState } from 'react';
import { apiFetch } from '../api';
import { toast, aviso, confirmar } from '../utils/notify';

const VACIO = { nombre: '', direccion: '', telefono: '' };

export const TalleresView = ({ talleres }) => {
  const [form, setForm] = useState(VACIO);
  const [editando, setEditando] = useState(null);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const recargar = () => window.dispatchEvent(new Event('taller:reload'));

  const handleGuardar = async (e) => {
    e.preventDefault();
    try {
      if (editando) {
        await apiFetch(`/api/talleres/${editando.id}`, { method: 'PUT', body: JSON.stringify(form) });
        toast('Sucursal actualizada');
      } else {
        await apiFetch('/api/talleres', { method: 'POST', body: JSON.stringify(form) });
        toast('Sucursal agregada');
      }
      recargar(); setForm(VACIO); setEditando(null);
    } catch (err) { aviso(err.message, 'error'); }
  };

  const toggleActivo = async (t) => {
    try {
      await apiFetch(`/api/talleres/${t.id}`, { method: 'PUT', body: JSON.stringify({ activo: !t.activo }) });
      toast(t.activo ? 'Sucursal desactivada' : 'Sucursal activada');
      recargar();
    } catch (err) { aviso(err.message, 'error'); }
  };

  return (
    <div className="row g-4">
      <div className="col-lg-4">
        <div className="card shadow-sm">
          <div className="card-header bg-white fw-bold">{editando ? 'Editar sucursal' : 'Nueva sucursal'}</div>
          <div className="card-body">
            <form onSubmit={handleGuardar} className="vstack gap-2">
              <input className="form-control" placeholder="Nombre *" value={form.nombre} onChange={set('nombre')} required />
              <input className="form-control" placeholder="Dirección" value={form.direccion} onChange={set('direccion')} />
              <input className="form-control" placeholder="Teléfono" value={form.telefono} onChange={set('telefono')} />
              <div className="d-flex gap-2">
                <button className="btn btn-primary flex-grow-1">{editando ? 'Guardar' : 'Agregar'}</button>
                {editando && <button type="button" className="btn btn-outline-secondary" onClick={() => { setEditando(null); setForm(VACIO); }}>Cancelar</button>}
              </div>
            </form>
          </div>
        </div>
      </div>

      <div className="col-lg-8">
        <div className="card shadow-sm">
          <div className="card-header bg-white fw-bold">Sucursales</div>
          <div className="table-responsive">
            <table className="table table-hover mb-0 align-middle">
              <thead className="table-light">
                <tr><th>Sucursal</th><th>Dirección</th><th>Teléfono</th><th>Estado</th><th className="text-end">Acciones</th></tr>
              </thead>
              <tbody>
                {talleres.length === 0 && <tr><td colSpan={5} className="text-center text-muted py-4">Sin sucursales</td></tr>}
                {talleres.map((t) => (
                  <tr key={t.id} className={t.activo ? '' : 'text-muted'}>
                    <td className="fw-semibold"><i className="bi bi-shop me-2 text-primary"></i>{t.nombre}</td>
                    <td>{t.direccion || '—'}</td>
                    <td>{t.telefono || '—'}</td>
                    <td>
                      <span className={`badge ${t.activo ? 'bg-success-subtle text-success' : 'bg-secondary-subtle text-secondary'}`}>
                        {t.activo ? 'Activa' : 'Inactiva'}
                      </span>
                    </td>
                    <td className="text-end">
                      <div className="btn-group btn-group-sm">
                        <button className="btn btn-outline-primary" onClick={() => { setEditando(t); setForm({ nombre: t.nombre, direccion: t.direccion || '', telefono: t.telefono || '' }); }}>
                          <i className="bi bi-pencil"></i>
                        </button>
                        <button className="btn btn-outline-secondary" title={t.activo ? 'Desactivar' : 'Activar'} onClick={() => toggleActivo(t)}>
                          <i className={`bi ${t.activo ? 'bi-toggle-on' : 'bi-toggle-off'}`}></i>
                        </button>
                        <button className="btn btn-outline-danger" onClick={async () => {
                          if (!(await confirmar(`¿Eliminar la sucursal "${t.nombre}"?`))) return;
                          try { await apiFetch(`/api/talleres/${t.id}`, { method: 'DELETE' }); toast('Eliminada'); recargar(); }
                          catch (err) { aviso(err.message, 'error'); }
                        }}>
                          <i className="bi bi-trash"></i>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
