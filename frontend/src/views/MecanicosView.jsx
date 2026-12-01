import React, { useState } from 'react';
import { apiFetch } from '../api';
import { toast, aviso, confirmar } from '../utils/notify';
import { fmtGs } from '../utils/estados';
import { Avatar } from '../components/Avatar';

const VACIO = { nombre: '', apellido: '', telefono: '', especialidad: '', tallerId: '', valorHora: '' };

export const MecanicosView = ({ mecanicos, talleres = [] }) => {
  const [form, setForm] = useState(VACIO);
  const [editando, setEditando] = useState(null);
  const [accesoDe, setAccesoDe] = useState(null);
  const [accesoForm, setAccesoForm] = useState({ usuario: '', password: '' });

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const recargar = () => window.dispatchEvent(new Event('taller:reload'));

  const handleGuardar = async (e) => {
    e.preventDefault();
    try {
      if (editando) {
        await apiFetch(`/api/mecanicos/${editando.id}`, { method: 'PUT', body: JSON.stringify(form) });
        toast('Mecánico actualizado');
      } else {
        await apiFetch('/api/mecanicos', { method: 'POST', body: JSON.stringify(form) });
        toast('Mecánico agregado');
      }
      recargar(); setForm(VACIO); setEditando(null);
    } catch (err) { aviso(err.message, 'error'); }
  };

  const handleAcceso = async (e) => {
    e.preventDefault();
    try {
      await apiFetch(`/api/mecanicos/${accesoDe.id}/acceso`, { method: 'POST', body: JSON.stringify(accesoForm) });
      toast('Acceso configurado');
      setAccesoDe(null); setAccesoForm({ usuario: '', password: '' });
      recargar();
    } catch (err) { aviso(err.message, 'error'); }
  };

  return (
    <div className="row g-4">
      <div className="col-lg-4">
        <div className="card shadow-sm">
          <div className="card-header bg-white fw-bold">{editando ? 'Editar mecánico' : 'Nuevo mecánico'}</div>
          <div className="card-body">
            <form onSubmit={handleGuardar} className="vstack gap-2">
              <input className="form-control" placeholder="Nombre *" value={form.nombre} onChange={set('nombre')} required />
              <input className="form-control" placeholder="Apellido *" value={form.apellido} onChange={set('apellido')} required />
              <input className="form-control" placeholder="Teléfono" value={form.telefono} onChange={set('telefono')} />
              <input className="form-control" placeholder="Especialidad (ej. motor, frenos)" value={form.especialidad} onChange={set('especialidad')} />
              <select className="form-select" value={form.tallerId} onChange={set('tallerId')}>
                <option value="">Sucursal (cualquiera)</option>
                {talleres.filter((t) => t.activo).map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
              </select>
              <input className="form-control" type="number" min="0" placeholder="Tarifa por hora (Gs/h) — para la mano de obra"
                value={form.valorHora} onChange={set('valorHora')} />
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
          <div className="card-header bg-white fw-bold">Mecánicos</div>
          <div className="table-responsive">
            <table className="table table-hover mb-0 align-middle">
              <thead className="table-light">
                <tr><th>Mecánico</th><th>Teléfono</th><th>Especialidad</th><th>Sucursal</th><th>Gs/hora</th><th>Acceso</th><th className="text-end">Acciones</th></tr>
              </thead>
              <tbody>
                {mecanicos.length === 0 && <tr><td colSpan={7} className="text-center text-muted py-4">Sin mecánicos</td></tr>}
                {mecanicos.map((m) => (
                  <tr key={m.id} className={m.activo ? '' : 'text-muted'}>
                    <td>
                      <div className="d-flex align-items-center gap-2">
                        <Avatar jugador={m} size={32} />
                        <span className="fw-semibold">{m.apellido}, {m.nombre}</span>
                      </div>
                    </td>
                    <td>{m.telefono || '—'}</td>
                    <td>{m.especialidad || '—'}</td>
                    <td>{m.taller?.nombre || '—'}</td>
                    <td>{m.valorHora ? fmtGs(m.valorHora) : '—'}</td>
                    <td>
                      {m.accesoUsuario
                        ? <span className="badge bg-success-subtle text-success"><i className="bi bi-check-circle me-1"></i>{m.accesoUsuario}</span>
                        : <span className="badge bg-secondary-subtle text-secondary">Sin acceso</span>}
                    </td>
                    <td className="text-end">
                      <div className="btn-group btn-group-sm">
                        <button className="btn btn-outline-primary" onClick={() => { setEditando(m); setForm({ nombre: m.nombre, apellido: m.apellido, telefono: m.telefono || '', especialidad: m.especialidad || '', tallerId: m.tallerId || '', valorHora: m.valorHora ?? '' }); }}>
                          <i className="bi bi-pencil"></i>
                        </button>
                        <button className="btn btn-outline-secondary" title="Acceso a pantalla de mecánico"
                          onClick={() => { setAccesoDe(m); setAccesoForm({ usuario: m.accesoUsuario || '', password: '' }); }}>
                          <i className="bi bi-key"></i>
                        </button>
                        <button className="btn btn-outline-danger" onClick={async () => {
                          if (!(await confirmar(`¿Eliminar a ${m.nombre} ${m.apellido}?`))) return;
                          try { await apiFetch(`/api/mecanicos/${m.id}`, { method: 'DELETE' }); toast('Eliminado'); recargar(); }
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

      {accesoDe && (
        <>
          <div className="modal-backdrop fade show" onClick={() => setAccesoDe(null)}></div>
          <div className="modal fade show d-block" tabIndex={-1}>
            <div className="modal-dialog modal-dialog-centered">
              <div className="modal-content">
                <div className="modal-header">
                  <h6 className="modal-title"><i className="bi bi-key me-2"></i>Acceso — {accesoDe.nombre} {accesoDe.apellido}</h6>
                  <button className="btn-close" onClick={() => setAccesoDe(null)}></button>
                </div>
                <form onSubmit={handleAcceso}>
                  <div className="modal-body">
                    <input className="form-control mb-2" placeholder="Usuario" value={accesoForm.usuario}
                      onChange={(e) => setAccesoForm({ ...accesoForm, usuario: e.target.value })}
                      required={!accesoDe.accesoUsuario} />
                    <input className="form-control" type="password" placeholder="Contraseña" value={accesoForm.password}
                      onChange={(e) => setAccesoForm({ ...accesoForm, password: e.target.value })}
                      required={!accesoDe.accesoUsuario} />
                  </div>
                  <div className="modal-footer">
                    <button type="button" className="btn btn-outline-secondary" onClick={() => setAccesoDe(null)}>Cancelar</button>
                    <button className="btn btn-primary">Guardar acceso</button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
