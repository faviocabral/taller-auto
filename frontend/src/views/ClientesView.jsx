import React, { useState } from 'react';
import { apiFetch } from '../api';
import { Paginador } from '../components/Paginador';
import { usePaginacion } from '../hooks/usePaginacion';
import { toast, aviso, confirmar } from '../utils/notify';
import { useStore } from '../store';

const VACIO = { nombre: '', apellido: '', documento: '', telefono: '', email: '', direccion: '' };

export const ClientesView = ({ clientes }) => {
  const [busqueda, setBusqueda] = useState('');
  const [form, setForm] = useState(VACIO);
  const [editando, setEditando] = useState(null);
  const [accesoDe, setAccesoDe] = useState(null);
  const [accesoForm, setAccesoForm] = useState({ usuario: '', password: '' });
  const [guardandoAcceso, setGuardandoAcceso] = useState(false);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const filtrados = clientes.filter((c) =>
    `${c.nombre} ${c.apellido} ${c.documento || ''} ${c.telefono || ''}`
      .toLowerCase().includes(busqueda.toLowerCase()));

  const { pagina, totalPaginas, porPagina, items, desde, hasta, setPagina, setPorPagina } =
    usePaginacion(filtrados.length);
  const paginados = filtrados.slice(desde, hasta);

  const handleGuardar = async (e) => {
    e.preventDefault();
    try {
      if (editando) {
        await apiFetch(`/api/clientes/${editando.id}`, { method: 'PUT', body: JSON.stringify(form) });
        toast('Cliente actualizado');
      } else {
        await apiFetch('/api/clientes', { method: 'POST', body: JSON.stringify(form) });
        toast('Cliente creado');
      }
      recargar();
      setForm(VACIO); setEditando(null);
    } catch (err) { aviso(err.message, 'error'); }
  };

  const recargar = () => window.dispatchEvent(new Event('taller:reload'));

  const handleEliminar = async (c) => {
    if (!(await confirmar(`¿Eliminar a ${c.nombre} ${c.apellido}?`, 'Se borrarán también sus vehículos, órdenes y pagos.'))) return;
    try {
      await apiFetch(`/api/clientes/${c.id}`, { method: 'DELETE' });
      toast('Cliente eliminado');
      recargar();
    } catch (err) { aviso(err.message, 'error'); }
  };

  const handleAcceso = async (e) => {
    e.preventDefault();
    setGuardandoAcceso(true);
    try {
      await apiFetch(`/api/clientes/${accesoDe.id}/acceso`, {
        method: 'POST', body: JSON.stringify(accesoForm),
      });
      toast('Acceso al portal configurado');
      setAccesoDe(null); setAccesoForm({ usuario: '', password: '' });
      recargar();
    } catch (err) { aviso(err.message, 'error'); }
    finally { setGuardandoAcceso(false); }
  };

  return (
    <div className="row g-4">
      <div className="col-lg-4">
        <div className="card shadow-sm">
          <div className="card-header bg-white fw-bold">
            {editando ? 'Editar cliente' : 'Nuevo cliente'}
          </div>
          <div className="card-body">
            <form onSubmit={handleGuardar} className="vstack gap-2">
              <input className="form-control" placeholder="Nombre *" value={form.nombre} onChange={set('nombre')} required />
              <input className="form-control" placeholder="Apellido *" value={form.apellido} onChange={set('apellido')} required />
              <input className="form-control" placeholder="Documento (CI/RUC)" value={form.documento} onChange={set('documento')} />
              <input className="form-control" placeholder="Teléfono" value={form.telefono} onChange={set('telefono')} />
              <input className="form-control" type="email" placeholder="Email" value={form.email} onChange={set('email')} />
              <input className="form-control" placeholder="Dirección" value={form.direccion} onChange={set('direccion')} />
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
          <div className="card-header bg-white d-flex justify-content-between align-items-center">
            <span className="fw-bold">Clientes</span>
            <input className="form-control form-control-sm" style={{ maxWidth: '260px' }}
              placeholder="Buscar..." value={busqueda} onChange={(e) => { setBusqueda(e.target.value); setPagina(1); }} />
          </div>
          <div className="table-responsive">
            <table className="table table-hover mb-0 align-middle">
              <thead className="table-light">
                <tr><th>Cliente</th><th>Documento</th><th>Teléfono</th><th>Portal</th><th className="text-end">Acciones</th></tr>
              </thead>
              <tbody>
                {paginados.length === 0 && <tr><td colSpan={5} className="text-center text-muted py-4">Sin clientes</td></tr>}
                {paginados.map((c) => (
                  <tr key={c.id} className={c.activo ? '' : 'text-muted'}>
                    <td>
                      <div className="fw-semibold">{c.apellido}, {c.nombre}</div>
                      <div className="small text-muted">{c.email || c.direccion || ''}</div>
                    </td>
                    <td>{c.documento || '—'}</td>
                    <td>{c.telefono || '—'}</td>
                    <td>
                      {c.accesoUsuario
                        ? <span className="badge bg-success-subtle text-success"><i className="bi bi-check-circle me-1"></i>{c.accesoUsuario}</span>
                        : <span className="badge bg-secondary-subtle text-secondary">Sin acceso</span>}
                    </td>
                    <td className="text-end">
                      <div className="btn-group btn-group-sm">
                        <button className="btn btn-outline-primary" title="Editar"
                          onClick={() => { setEditando(c); setForm({ nombre: c.nombre, apellido: c.apellido, documento: c.documento || '', telefono: c.telefono || '', email: c.email || '', direccion: c.direccion || '' }); }}>
                          <i className="bi bi-pencil"></i>
                        </button>
                        <button className="btn btn-outline-secondary" title="Acceso al portal"
                          onClick={() => { setAccesoDe(c); setAccesoForm({ usuario: c.accesoUsuario || '', password: '' }); }}>
                          <i className="bi bi-key"></i>
                        </button>
                        <button className="btn btn-outline-danger" title="Eliminar" onClick={() => handleEliminar(c)}>
                          <i className="bi bi-trash"></i>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Paginador pagina={pagina} totalPaginas={totalPaginas} onChange={setPagina}
            desde={desde} hasta={hasta} total={filtrados.length}
            porPagina={porPagina} onPorPagina={setPorPagina} />
        </div>
      </div>

      {accesoDe && (
        <>
          <div className="modal-backdrop fade show" onClick={() => setAccesoDe(null)}></div>
          <div className="modal fade show d-block" tabIndex={-1}>
            <div className="modal-dialog modal-dialog-centered">
              <div className="modal-content">
                <div className="modal-header">
                  <h6 className="modal-title"><i className="bi bi-key me-2"></i>Portal — {accesoDe.nombre} {accesoDe.apellido}</h6>
                  <button className="btn-close" onClick={() => setAccesoDe(null)}></button>
                </div>
                <form onSubmit={handleAcceso}>
                  <div className="modal-body">
                    {accesoDe.accesoUsuario && (
                      <div className="alert alert-info py-2 small">
                        Ya tiene acceso ({accesoDe.accesoUsuario}). Completá para cambiar usuario o contraseña.
                      </div>
                    )}
                    <input className="form-control mb-2" placeholder="Usuario" value={accesoForm.usuario}
                      onChange={(e) => setAccesoForm({ ...accesoForm, usuario: e.target.value })}
                      required={!accesoDe.accesoUsuario} />
                    <input className="form-control" type="password" placeholder="Contraseña" value={accesoForm.password}
                      onChange={(e) => setAccesoForm({ ...accesoForm, password: e.target.value })}
                      required={!accesoDe.accesoUsuario} />
                  </div>
                  <div className="modal-footer">
                    <button type="button" className="btn btn-outline-secondary" onClick={() => setAccesoDe(null)}>Cancelar</button>
                    <button className="btn btn-primary" disabled={guardandoAcceso}>
                      {guardandoAcceso ? 'Guardando...' : 'Guardar acceso'}
                    </button>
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
