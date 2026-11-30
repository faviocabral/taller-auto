import React, { useState } from 'react';
import { apiFetch } from '../api';
import { toast, aviso, confirmar } from '../utils/notify';
import { ESTADO_AGENDA, PRIORIDAD, fmtFechaHora } from '../utils/estados';

const VACIO = { clienteId: '', vehiculoId: '', tallerId: '', fechaHora: '', motivo: '', nota: '' };
// Orden de prioridad para listar: lo próximo a atender primero
const ORDEN_ESTADO = { confirmado: 0, pendiente: 1, completado: 2, ausente: 3, cancelado: 4 };

export const AgendaView = ({ agendamientos, clientes, vehiculos, talleres, mecanicos }) => {
  const [form, setForm] = useState(VACIO);
  const [editando, setEditando] = useState(null);
  const [recepcionDe, setRecepcionDe] = useState(null);
  const [recepcionForm, setRecepcionForm] = useState({ mecanicoId: '', kmIngreso: '', prioridad: 'normal', observaciones: '' });
  const [verPasados, setVerPasados] = useState(false);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const recargar = () => window.dispatchEvent(new Event('taller:reload'));

  const vehiculosDelCliente = vehiculos.filter((v) => !form.clienteId || v.clienteId === Number(form.clienteId));

  const ahora = new Date();
  const proximos = agendamientos
    .filter((a) => ['pendiente', 'confirmado'].includes(a.estado) && new Date(a.fechaHora) >= ahora - 86400000)
    .sort((a, b) => new Date(a.fechaHora) - new Date(b.fechaHora));
  const resto = agendamientos
    .filter((a) => !proximos.includes(a))
    .sort((a, b) => ORDEN_ESTADO[a.estado] - ORDEN_ESTADO[b.estado] || new Date(b.fechaHora) - new Date(a.fechaHora));
  const lista = verPasados ? [...proximos, ...resto] : proximos;

  const handleGuardar = async (e) => {
    e.preventDefault();
    try {
      const body = { ...form, fechaHora: form.fechaHora ? new Date(form.fechaHora).toISOString() : null };
      if (editando) {
        await apiFetch(`/api/agendamientos/${editando.id}`, { method: 'PUT', body: JSON.stringify(body) });
        toast('Turno actualizado');
      } else {
        await apiFetch('/api/agendamientos', { method: 'POST', body: JSON.stringify(body) });
        toast('Turno agendado');
      }
      recargar(); setForm(VACIO); setEditando(null);
    } catch (err) { aviso(err.message, 'error'); }
  };

  const cambiarEstado = async (a, estado) => {
    try {
      await apiFetch(`/api/agendamientos/${a.id}/estado`, { method: 'PUT', body: JSON.stringify({ estado }) });
      toast(`Turno ${ESTADO_AGENDA[estado].label.toLowerCase()}`);
      recargar();
    } catch (err) { aviso(err.message, 'error'); }
  };

  const handleRecepcionar = async (e) => {
    e.preventDefault();
    try {
      const orden = await apiFetch(`/api/agendamientos/${recepcionDe.id}/recepcionar`, {
        method: 'POST',
        body: JSON.stringify({
          mecanicoId: recepcionForm.mecanicoId || null,
          kmIngreso: recepcionForm.kmIngreso || null,
          prioridad: recepcionForm.prioridad,
          observaciones: recepcionForm.observaciones || null,
        }),
      });
      toast(`Orden #${orden.id} creada — el vehículo ingresó al taller`);
      setRecepcionDe(null);
      setRecepcionForm({ mecanicoId: '', kmIngreso: '', prioridad: 'normal', observaciones: '' });
      recargar();
    } catch (err) { aviso(err.message, 'error'); }
  };

  return (
    <div className="row g-4">
      <div className="col-lg-4">
        <div className="card shadow-sm">
          <div className="card-header bg-white fw-bold">{editando ? `Editar turno #${editando.id}` : 'Nuevo turno'}</div>
          <div className="card-body">
            <form onSubmit={handleGuardar} className="vstack gap-2">
              <select className="form-select" value={form.clienteId}
                onChange={(e) => setForm({ ...form, clienteId: e.target.value, vehiculoId: '' })}
                required disabled={!!editando}>
                <option value="">Cliente *</option>
                {clientes.filter((c) => c.activo).map((c) => <option key={c.id} value={c.id}>{c.apellido}, {c.nombre}</option>)}
              </select>
              <select className="form-select" value={form.vehiculoId} onChange={set('vehiculoId')} required disabled={!form.clienteId}>
                <option value="">Vehículo *</option>
                {vehiculosDelCliente.map((v) => <option key={v.id} value={v.id}>{v.marca} {v.modelo} {v.patente ? `· ${v.patente}` : ''}</option>)}
              </select>
              <select className="form-select" value={form.tallerId} onChange={set('tallerId')}>
                <option value="">Sucursal (cualquiera)</option>
                {talleres.filter((t) => t.activo).map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
              </select>
              <input className="form-control" type="datetime-local" value={form.fechaHora} onChange={set('fechaHora')} required />
              <input className="form-control" placeholder="Motivo del turno" value={form.motivo} onChange={set('motivo')} />
              <input className="form-control" placeholder="Nota interna" value={form.nota} onChange={set('nota')} />
              <div className="d-flex gap-2">
                <button className="btn btn-primary flex-grow-1">{editando ? 'Guardar' : 'Agendar'}</button>
                {editando && <button type="button" className="btn btn-outline-secondary" onClick={() => { setEditando(null); setForm(VACIO); }}>Cancelar</button>}
              </div>
            </form>
          </div>
        </div>
      </div>

      <div className="col-lg-8">
        <div className="card shadow-sm">
          <div className="card-header bg-white d-flex justify-content-between align-items-center">
            <span className="fw-bold">Turnos</span>
            <button className="btn btn-sm btn-outline-secondary" onClick={() => setVerPasados(!verPasados)}>
              {verPasados ? 'Ocultar historial' : 'Ver historial'}
            </button>
          </div>
          <div className="table-responsive">
            <table className="table table-hover mb-0 align-middle">
              <thead className="table-light">
                <tr><th>Fecha</th><th>Cliente / Vehículo</th><th>Sucursal</th><th>Motivo</th><th>Estado</th><th className="text-end">Acciones</th></tr>
              </thead>
              <tbody>
                {lista.length === 0 && <tr><td colSpan={6} className="text-center text-muted py-4">Sin turnos próximos</td></tr>}
                {lista.map((a) => {
                  const cfg = ESTADO_AGENDA[a.estado] || { label: a.estado, badge: 'bg-secondary' };
                  return (
                    <tr key={a.id}>
                      <td>
                        <div className="fw-semibold">{fmtFechaHora(a.fechaHora)}</div>
                        {a.creadoPor === 'cliente' && <span className="badge bg-info-subtle text-info">del portal</span>}
                      </td>
                      <td>
                        <div className="fw-semibold">{a.cliente?.nombre || `#${a.clienteId}`}</div>
                        <div className="small text-muted">{a.vehiculo?.nombre} {a.vehiculo?.patente && `· ${a.vehiculo.patente}`}</div>
                      </td>
                      <td>{a.taller?.nombre || '—'}</td>
                      <td className="small">{a.motivo || '—'}</td>
                      <td><span className={`badge ${cfg.badge}`}>{cfg.label}</span></td>
                      <td className="text-end">
                        <div className="btn-group btn-group-sm">
                          {a.estado === 'pendiente' && (
                            <button className="btn btn-outline-primary" title="Confirmar turno" onClick={() => cambiarEstado(a, 'confirmado')}>
                              <i className="bi bi-check-lg"></i>
                            </button>
                          )}
                          {['pendiente', 'confirmado'].includes(a.estado) && (
                            <button className="btn btn-success" title="Recepcionar → crea la orden"
                              onClick={() => setRecepcionDe(a)}>
                              <i className="bi bi-box-arrow-in-right"></i>
                            </button>
                          )}
                          {['pendiente', 'confirmado'].includes(a.estado) && (
                            <button className="btn btn-outline-primary" title="Editar / reagendar" onClick={() => {
                              setEditando(a);
                              setForm({
                                clienteId: a.clienteId, vehiculoId: a.vehiculoId, tallerId: a.tallerId || '',
                                fechaHora: a.fechaHora ? new Date(new Date(a.fechaHora).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '',
                                motivo: a.motivo || '', nota: a.nota || '',
                              });
                            }}>
                              <i className="bi bi-pencil"></i>
                            </button>
                          )}
                          {a.estado === 'confirmado' && (
                            <button className="btn btn-outline-secondary" title="No vino" onClick={() => cambiarEstado(a, 'ausente')}>
                              <i className="bi bi-person-x"></i>
                            </button>
                          )}
                          {['pendiente', 'confirmado'].includes(a.estado) && (
                            <button className="btn btn-outline-danger" title="Cancelar turno"
                              onClick={async () => { if (await confirmar('¿Cancelar el turno?')) cambiarEstado(a, 'cancelado'); }}>
                              <i className="bi bi-x-lg"></i>
                            </button>
                          )}
                          {a.ordenId && <span className="badge bg-dark ms-1">orden #{a.ordenId}</span>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {recepcionDe && (
        <>
          <div className="modal-backdrop fade show" onClick={() => setRecepcionDe(null)}></div>
          <div className="modal fade show d-block" tabIndex={-1}>
            <div className="modal-dialog modal-dialog-centered">
              <div className="modal-content">
                <div className="modal-header">
                  <h6 className="modal-title"><i className="bi bi-box-arrow-in-right me-2"></i>Recepcionar — {recepcionDe.vehiculo?.nombre}</h6>
                  <button className="btn-close" onClick={() => setRecepcionDe(null)}></button>
                </div>
                <form onSubmit={handleRecepcionar}>
                  <div className="modal-body vstack gap-2">
                    <div className="small text-muted">
                      {recepcionDe.cliente?.nombre} · {fmtFechaHora(recepcionDe.fechaHora)} · {recepcionDe.motivo || 'sin motivo'}
                    </div>
                    <select className="form-select" value={recepcionForm.mecanicoId}
                      onChange={(e) => setRecepcionForm({ ...recepcionForm, mecanicoId: e.target.value })}>
                      <option value="">Mecánico (sin asignar)</option>
                      {mecanicos.filter((m) => m.activo).map((m) => <option key={m.id} value={m.id}>{m.apellido}, {m.nombre}</option>)}
                    </select>
                    <div className="d-flex gap-2">
                      <input className="form-control" type="number" placeholder="Km de ingreso" value={recepcionForm.kmIngreso}
                        onChange={(e) => setRecepcionForm({ ...recepcionForm, kmIngreso: e.target.value })} />
                      <select className="form-select" value={recepcionForm.prioridad}
                        onChange={(e) => setRecepcionForm({ ...recepcionForm, prioridad: e.target.value })}>
                        {Object.entries(PRIORIDAD).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                      </select>
                    </div>
                    <input className="form-control" placeholder="Observaciones" value={recepcionForm.observaciones}
                      onChange={(e) => setRecepcionForm({ ...recepcionForm, observaciones: e.target.value })} />
                  </div>
                  <div className="modal-footer">
                    <button type="button" className="btn btn-outline-secondary" onClick={() => setRecepcionDe(null)}>Cancelar</button>
                    <button className="btn btn-success"><i className="bi bi-check-lg me-1"></i>Crear orden</button>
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
