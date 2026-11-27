import React, { useState } from 'react';
import { apiFetch, apiFetchForm } from '../api';
import { moverOrden } from '../store';
import { toast, aviso, confirmar } from '../utils/notify';
import { ESTADO_ORDEN, COLUMNAS_KANBAN, PRIORIDAD, TIPO_EVIDENCIA, fmtGs, fmtFecha, fmtFechaHora } from '../utils/estados';

const VACIO = { vehiculoId: '', mecanicoId: '', motivo: '', kmIngreso: '', prioridad: 'normal', observaciones: '' };

export const OrdenesView = ({ ordenes, clientes, vehiculos, mecanicos }) => {
  const [form, setForm] = useState(VACIO);
  const [verForm, setVerForm] = useState(false);
  const [detalle, setDetalle] = useState(null);
  const [dragOver, setDragOver] = useState(null);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const recargar = () => window.dispatchEvent(new Event('taller:reload'));
  const vehiculosDelCliente = (clienteId) => vehiculos.filter((v) => !clienteId || v.clienteId === Number(clienteId));

  const handleCrear = async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/api/ordenes', { method: 'POST', body: JSON.stringify(form) });
      toast('Orden creada');
      setForm(VACIO); setVerForm(false); recargar();
    } catch (err) { aviso(err.message, 'error'); }
  };

  const onDrop = async (e, estado) => {
    e.preventDefault();
    setDragOver(null);
    const id = Number(e.dataTransfer.getData('ordenId'));
    const orden = ordenes.find((o) => o.id === id);
    if (!orden || orden.estado === estado) return;
    const res = await moverOrden(id, estado);
    if (res) toast(`Orden #${id} → ${ESTADO_ORDEN[estado].label}`);
  };

  const porColumna = (estado) => ordenes.filter((o) => o.estado === estado);
  const vehiculosForm = vehiculosDelCliente(form.clienteId);

  return (
    <div>
      <div className="d-flex justify-content-between align-items-center mb-3">
        <div className="text-muted small">Arrastrá las tarjetas entre columnas para cambiar el estado.</div>
        <button className={`btn btn-sm ${verForm ? 'btn-outline-secondary' : 'btn-primary'}`} onClick={() => setVerForm(!verForm)}>
          <i className={`bi ${verForm ? 'bi-x' : 'bi-plus-lg'} me-1`}></i>{verForm ? 'Cerrar' : 'Nueva orden'}
        </button>
      </div>

      {verForm && (
        <div className="card shadow-sm mb-3">
          <div className="card-header bg-white fw-bold">Recepcionar vehículo</div>
          <div className="card-body">
            <form onSubmit={handleCrear} className="row g-2">
              <div className="col-md-3">
                <select className="form-select" value={form.clienteId || ''}
                  onChange={(e) => setForm({ ...form, clienteId: e.target.value, vehiculoId: '' })} required>
                  <option value="">Cliente *</option>
                  {clientes.filter((c) => c.activo).map((c) => <option key={c.id} value={c.id}>{c.apellido}, {c.nombre}</option>)}
                </select>
              </div>
              <div className="col-md-3">
                <select className="form-select" value={form.vehiculoId} onChange={set('vehiculoId')} required disabled={!form.clienteId}>
                  <option value="">Vehículo *</option>
                  {vehiculosForm.map((v) => <option key={v.id} value={v.id}>{v.marca} {v.modelo} {v.patente ? `· ${v.patente}` : ''}</option>)}
                </select>
              </div>
              <div className="col-md-3">
                <select className="form-select" value={form.mecanicoId} onChange={set('mecanicoId')}>
                  <option value="">Mecánico (sin asignar)</option>
                  {mecanicos.filter((m) => m.activo).map((m) => <option key={m.id} value={m.id}>{m.apellido}, {m.nombre}</option>)}
                </select>
              </div>
              <div className="col-md-3">
                <select className="form-select" value={form.prioridad} onChange={set('prioridad')}>
                  {Object.entries(PRIORIDAD).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </div>
              <div className="col-md-6">
                <input className="form-control" placeholder="Motivo de ingreso / diagnóstico inicial *" value={form.motivo} onChange={set('motivo')} required />
              </div>
              <div className="col-md-2">
                <input className="form-control" type="number" placeholder="Km" value={form.kmIngreso} onChange={set('kmIngreso')} />
              </div>
              <div className="col-md-4">
                <input className="form-control" placeholder="Observaciones" value={form.observaciones} onChange={set('observaciones')} />
              </div>
              <div className="col-12 text-end">
                <button className="btn btn-primary"><i className="bi bi-check-lg me-1"></i>Crear orden</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Kanban */}
      <div className="d-flex gap-3 overflow-auto pb-3" style={{ minHeight: '60vh' }}>
        {COLUMNAS_KANBAN.map((estado) => {
          const cfg = ESTADO_ORDEN[estado];
          const cards = porColumna(estado);
          return (
            <div key={estado}
              className={`flex-shrink-0 rounded bg-white shadow-sm border-top border-3 ${cfg.col} ${dragOver === estado ? 'bg-primary-subtle' : ''}`}
              style={{ width: '265px' }}
              onDragOver={(e) => { e.preventDefault(); setDragOver(estado); }}
              onDragLeave={() => setDragOver(null)}
              onDrop={(e) => onDrop(e, estado)}
            >
              <div className="p-2 border-bottom d-flex justify-content-between align-items-center">
                <span className={`badge ${cfg.badge}`}>{cfg.label}</span>
                <span className="badge bg-light text-dark border">{cards.length}</span>
              </div>
              <div className="p-2 vstack gap-2" style={{ minHeight: '120px' }}>
                {cards.map((o) => (
                  <div key={o.id} className="card border shadow-sm" style={{ cursor: 'grab' }}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('ordenId', String(o.id))}
                    onClick={() => setDetalle(o.id)}
                  >
                    <div className="card-body p-2">
                      <div className="d-flex justify-content-between align-items-start">
                        <span className="fw-bold small">#{o.id} {o.vehiculo?.nombre || 'Vehículo'}</span>
                        <span className={`badge ${PRIORIDAD[o.prioridad]?.badge || 'bg-light text-dark'}`}>{o.prioridad}</span>
                      </div>
                      <div className="small text-muted">{o.vehiculo?.patente && <span className="me-1">[{o.vehiculo.patente}]</span>}{o.cliente?.nombre}</div>
                      <div className="small text-truncate mt-1">{o.motivo || '—'}</div>
                      {o.mecanico?.nombre && <div className="small text-muted mt-1"><i className="bi bi-person-gear me-1"></i>{o.mecanico.nombre}</div>}
                    </div>
                  </div>
                ))}
                {cards.length === 0 && <div className="text-center text-muted small py-4">Sin órdenes</div>}
              </div>
            </div>
          );
        })}
      </div>

      {detalle && (
        <DetalleOrden ordenId={detalle} onClose={() => setDetalle(null)} recargar={recargar}
          clientes={clientes} vehiculos={vehiculos} mecanicos={mecanicos} />
      )}
    </div>
  );
};

// ── Detalle de la orden: datos + seguimiento + presupuesto + evidencias ──
function DetalleOrden({ ordenId, onClose, recargar, clientes, vehiculos, mecanicos }) {
  const [orden, setOrden] = useState(null);
  const [seguimiento, setSeguimiento] = useState([]);
  const [presupuesto, setPresupuesto] = useState(null);
  const [evidencias, setEvidencias] = useState([]);
  const [items, setItems] = useState([]);
  const [nota, setNota] = useState('');
  const [tab, setTab] = useState('detalle');
  const [imgModal, setImgModal] = useState(null);
  const [subiendo, setSubiendo] = useState(false);
  const [tipoEv, setTipoEv] = useState('trabajo');

  const cargar = async () => {
    try {
      const [o, seg, pre, ev] = await Promise.all([
        apiFetch(`/api/ordenes`).then((l) => l.find((x) => x.id === ordenId)),
        apiFetch(`/api/ordenes/${ordenId}/seguimiento`),
        apiFetch(`/api/ordenes/${ordenId}/presupuesto`),
        apiFetch(`/api/ordenes/${ordenId}/evidencias`),
      ]);
      setOrden(o); setSeguimiento(seg); setPresupuesto(pre); setEvidencias(ev);
      if (pre) setItems(pre.items.map((i) => ({ ...i })));
    } catch (e) { aviso(e.message, 'error'); }
  };
  React.useEffect(() => { cargar(); }, [ordenId]);

  const cfg = orden ? ESTADO_ORDEN[orden.estado] : null;

  const guardarItems = async () => {
    try {
      const p = presupuesto
        ? await apiFetch(`/api/presupuestos/${presupuesto.id}`, { method: 'PUT', body: JSON.stringify({ items }) })
        : await apiFetch(`/api/ordenes/${ordenId}/presupuesto`, { method: 'POST', body: JSON.stringify({}) });
      if (!presupuesto && items.length)
        await apiFetch(`/api/presupuestos/${p.id}`, { method: 'PUT', body: JSON.stringify({ items }) });
      toast('Presupuesto guardado');
      cargar();
    } catch (e) { aviso(e.message, 'error'); }
  };

  const enviarPresupuesto = async () => {
    if (!(await confirmar('¿Enviar presupuesto al cliente?', 'El cliente podrá aprobarlo o rechazarlo desde su portal.'))) return;
    try {
      await apiFetch(`/api/presupuestos/${presupuesto.id}/enviar`, { method: 'POST' });
      toast('Presupuesto enviado'); cargar(); recargar();
    } catch (e) { aviso(e.message, 'error'); }
  };

  const responderPresupuesto = async (respuesta) => {
    if (!(await confirmar(`¿Marcar como ${respuesta}?`, 'El cliente dio su respuesta verbalmente.'))) return;
    try {
      await apiFetch(`/api/presupuestos/${presupuesto.id}/responder`, { method: 'POST', body: JSON.stringify({ respuesta }) });
      toast(`Presupuesto ${respuesta}`); cargar(); recargar();
    } catch (e) { aviso(e.message, 'error'); }
  };

  const subirEvidencia = async (e) => {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo) return;
    setSubiendo(true);
    try {
      const fd = new FormData();
      fd.append('archivo', archivo);
      fd.append('tipo', tipoEv);
      await apiFetchForm(`/api/ordenes/${ordenId}/evidencias`, fd);
      toast('Evidencia subida'); cargar();
    } catch (err) { aviso(err.message, 'error'); }
    finally { setSubiendo(false); }
  };

  const agregarNota = async () => {
    if (!nota.trim()) return;
    try {
      await apiFetch(`/api/ordenes/${ordenId}/nota`, { method: 'POST', body: JSON.stringify({ nota }) });
      setNota(''); cargar();
    } catch (e) { aviso(e.message, 'error'); }
  };

  const total = items.reduce((a, i) => a + (Number(i.cantidad) || 0) * (Number(i.precioUnit) || 0), 0);

  if (!orden) return (
    <>
      <div className="modal-backdrop fade show"></div>
      <div className="modal fade show d-block"><div className="modal-dialog modal-lg modal-dialog-centered">
        <div className="modal-content"><div className="modal-body text-center py-5"><div className="spinner-border text-primary" /></div></div>
      </div></div>
    </>
  );

  return (
    <>
      <div className="modal-backdrop fade show" onClick={onClose}></div>
      <div className="modal fade show d-block" tabIndex={-1}>
        <div className="modal-dialog modal-xl modal-dialog-centered modal-dialog-scrollable">
          <div className="modal-content">
            <div className="modal-header">
              <h6 className="modal-title">
                Orden #{orden.id} — {orden.vehiculo?.nombre} {orden.vehiculo?.patente && <span className="badge bg-dark">{orden.vehiculo.patente}</span>}
                <span className={`badge ${cfg.badge} ms-2`}>{cfg.label}</span>
              </h6>
              <button className="btn-close" onClick={onClose}></button>
            </div>
            <div className="modal-body">
              <ul className="nav nav-tabs mb-3">
                {[['detalle', 'Detalle'], ['seguimiento', 'Seguimiento'], ['presupuesto', 'Presupuesto'], ['evidencias', 'Evidencias']].map(([k, l]) => (
                  <li className="nav-item" key={k}>
                    <button className={`nav-link ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>{l}</button>
                  </li>
                ))}
              </ul>

              {tab === 'detalle' && (
                <div className="row g-3">
                  <div className="col-md-6">
                    <table className="table table-sm">
                      <tbody>
                        <tr><th>Cliente</th><td>{orden.cliente?.nombre}</td></tr>
                        <tr><th>Vehículo</th><td>{orden.vehiculo?.nombre} {orden.vehiculo?.patente && `· ${orden.vehiculo.patente}`}</td></tr>
                        <tr><th>Mecánico</th><td>
                          <select className="form-select form-select-sm" value={orden.mecanicoId || ''}
                            onChange={async (e) => {
                              try {
                                await apiFetch(`/api/ordenes/${orden.id}`, { method: 'PUT', body: JSON.stringify({ mecanicoId: e.target.value || null }) });
                                toast('Mecánico asignado'); cargar(); recargar();
                              } catch (err) { aviso(err.message, 'error'); }
                            }}>
                            <option value="">Sin asignar</option>
                            {mecanicos.filter((m) => m.activo).map((m) => <option key={m.id} value={m.id}>{m.apellido}, {m.nombre}</option>)}
                          </select>
                        </td></tr>
                        <tr><th>Prioridad</th><td><span className={`badge ${PRIORIDAD[orden.prioridad]?.badge}`}>{orden.prioridad}</span></td></tr>
                        <tr><th>Recepción</th><td>{fmtFechaHora(orden.fechaRecepcion)}</td></tr>
                        <tr><th>Km ingreso</th><td>{orden.kmIngreso?.toLocaleString('es-PY') || '—'}</td></tr>
                        {orden.fechaEntrega && <tr><th>Entrega</th><td>{fmtFechaHora(orden.fechaEntrega)}</td></tr>}
                      </tbody>
                    </table>
                  </div>
                  <div className="col-md-6">
                    <div className="fw-bold small text-muted mb-1">Motivo de ingreso</div>
                    <p className="small">{orden.motivo || '—'}</p>
                    <div className="fw-bold small text-muted mb-1">Observaciones</div>
                    <p className="small">{orden.observaciones || '—'}</p>
                    {orden.estado !== 'cancelado' && orden.estado !== 'entregado' && (
                      <button className="btn btn-outline-danger btn-sm" onClick={async () => {
                        if (!(await confirmar('¿Cancelar la orden?'))) return;
                        const r = await moverOrden(orden.id, 'cancelado');
                        if (r) { toast('Orden cancelada'); cargar(); recargar(); }
                      }}><i className="bi bi-x-circle me-1"></i>Cancelar orden</button>
                    )}
                  </div>
                </div>
              )}

              {tab === 'seguimiento' && (
                <div>
                  <div className="d-flex gap-2 mb-3">
                    <input className="form-control form-control-sm" placeholder="Nota para el cliente (ej: esperando repuesto)..."
                      value={nota} onChange={(e) => setNota(e.target.value)} />
                    <button className="btn btn-sm btn-primary" onClick={agregarNota}><i className="bi bi-send"></i></button>
                  </div>
                  <div className="vstack gap-2">
                    {seguimiento.map((s) => (
                      <div key={s.id} className="d-flex gap-2 align-items-start border-bottom pb-2">
                        <span className={`badge ${ESTADO_ORDEN[s.estado]?.badge || 'bg-secondary'}`} style={{ minWidth: '90px' }}>
                          {ESTADO_ORDEN[s.estado]?.label || s.estado}
                        </span>
                        <div className="flex-grow-1">
                          <div className="small">{s.nota || 'Cambio de estado'}</div>
                          <div className="text-muted" style={{ fontSize: '11px' }}>
                            {fmtFechaHora(s.creadoEn)} · por {s.creadoPor === 'cliente' ? 'el cliente' : s.creadoPor === 'mecanico' ? 'el mecánico' : 'el taller'}
                          </div>
                        </div>
                      </div>
                    ))}
                    {seguimiento.length === 0 && <div className="text-muted small">Sin seguimiento aún.</div>}
                  </div>
                </div>
              )}

              {tab === 'presupuesto' && (
                <div>
                  {!presupuesto && <div className="alert alert-info small">Aún no hay presupuesto. Agregá ítems y guardá para crearlo.</div>}
                  {presupuesto && (
                    <div className="d-flex justify-content-between align-items-center mb-2">
                      <span className={`badge ${presupuesto.estado === 'aprobado' ? 'bg-success' : presupuesto.estado === 'rechazado' ? 'bg-danger' : presupuesto.estado === 'enviado' ? 'bg-info text-dark' : 'bg-secondary'}`}>
                        {presupuesto.estado === 'borrador' ? 'Borrador' : presupuesto.estado === 'enviado' ? 'Enviado al cliente' : presupuesto.estado === 'aprobado' ? 'Aprobado' : 'Rechazado'}
                      </span>
                      <div className="d-flex gap-2">
                        {presupuesto.estado === 'borrador' && <button className="btn btn-sm btn-primary" onClick={enviarPresupuesto}><i className="bi bi-send me-1"></i>Enviar al cliente</button>}
                        {presupuesto.estado === 'enviado' && <>
                          <button className="btn btn-sm btn-success" onClick={() => responderPresupuesto('aprobado')}><i className="bi bi-check-lg me-1"></i>Marcar aprobado</button>
                          <button className="btn btn-sm btn-outline-danger" onClick={() => responderPresupuesto('rechazado')}>Marcar rechazado</button>
                        </>}
                      </div>
                    </div>
                  )}
                  {(!presupuesto || presupuesto.estado === 'borrador') && (
                    <>
                      <table className="table table-sm align-middle">
                        <thead className="table-light"><tr><th>Descripción</th><th style={{ width: '120px' }}>Tipo</th><th style={{ width: '80px' }}>Cant.</th><th style={{ width: '130px' }}>P. unitario</th><th className="text-end" style={{ width: '110px' }}>Subtotal</th><th style={{ width: '40px' }}></th></tr></thead>
                        <tbody>
                          {items.map((it, i) => (
                            <tr key={i}>
                              <td><input className="form-control form-control-sm" value={it.descripcion}
                                onChange={(e) => setItems(items.map((x, j) => j === i ? { ...x, descripcion: e.target.value } : x))} /></td>
                              <td>
                                <select className="form-select form-select-sm" value={it.tipo}
                                  onChange={(e) => setItems(items.map((x, j) => j === i ? { ...x, tipo: e.target.value } : x))}>
                                  <option value="mano_obra">Mano de obra</option><option value="repuesto">Repuesto</option><option value="otro">Otro</option>
                                </select>
                              </td>
                              <td><input className="form-control form-control-sm" type="number" min="1" value={it.cantidad}
                                onChange={(e) => setItems(items.map((x, j) => j === i ? { ...x, cantidad: e.target.value } : x))} /></td>
                              <td><input className="form-control form-control-sm text-end" type="number" min="0" value={it.precioUnit}
                                onChange={(e) => setItems(items.map((x, j) => j === i ? { ...x, precioUnit: e.target.value } : x))} /></td>
                              <td className="text-end small">{fmtGs((Number(it.cantidad) || 0) * (Number(it.precioUnit) || 0))}</td>
                              <td><button className="btn btn-sm btn-outline-danger" onClick={() => setItems(items.filter((_, j) => j !== i))}><i className="bi bi-x"></i></button></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <button className="btn btn-sm btn-outline-primary mb-2" onClick={() => setItems([...items, { descripcion: '', tipo: 'mano_obra', cantidad: 1, precioUnit: 0 }])}>
                        <i className="bi bi-plus-lg me-1"></i>Ítem
                      </button>
                      <div className="d-flex justify-content-between align-items-center border-top pt-2">
                        <span className="fw-bold">Total: {fmtGs(total)}</span>
                        <button className="btn btn-primary btn-sm" onClick={guardarItems}><i className="bi bi-save me-1"></i>Guardar presupuesto</button>
                      </div>
                    </>
                  )}
                  {presupuesto && presupuesto.estado !== 'borrador' && (
                    <table className="table table-sm">
                      <thead className="table-light"><tr><th>Descripción</th><th>Tipo</th><th className="text-end">Cant.</th><th className="text-end">P. unitario</th><th className="text-end">Subtotal</th></tr></thead>
                      <tbody>
                        {presupuesto.items.map((i) => (
                          <tr key={i.id}><td>{i.descripcion}</td><td className="small">{i.tipo === 'mano_obra' ? 'Mano de obra' : i.tipo === 'repuesto' ? 'Repuesto' : 'Otro'}</td>
                            <td className="text-end">{i.cantidad}</td><td className="text-end">{fmtGs(i.precioUnit)}</td><td className="text-end">{fmtGs(i.cantidad * i.precioUnit)}</td></tr>
                        ))}
                        <tr><td colSpan={4} className="text-end fw-bold">Total</td><td className="text-end fw-bold">{fmtGs(presupuesto.total)}</td></tr>
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {tab === 'evidencias' && (
                <div>
                  <div className="d-flex gap-2 align-items-center mb-3">
                    <select className="form-select form-select-sm" style={{ maxWidth: '170px' }} value={tipoEv} onChange={(e) => setTipoEv(e.target.value)}>
                      {Object.entries(TIPO_EVIDENCIA).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                    <label className={`btn btn-sm btn-primary ${subiendo ? 'disabled' : ''}`}>
                      {subiendo ? <span className="spinner-border spinner-border-sm"></span> : <><i className="bi bi-camera me-1"></i>Subir foto/video</>}
                      <input type="file" accept="image/*,video/*" hidden onChange={subirEvidencia} disabled={subiendo} />
                    </label>
                  </div>
                  <div className="row g-2">
                    {evidencias.map((ev) => (
                      <div key={ev.id} className="col-4 col-md-3">
                        <div className="card border">
                          {ev.url && /\.(mp4|mov|webm)$/i.test(ev.url.split('?')[0])
                            ? <video src={ev.url} controls className="card-img-top" style={{ height: '110px', objectFit: 'cover' }} />
                            : <img src={ev.url || ''} className="card-img-top" style={{ height: '110px', objectFit: 'cover', cursor: ev.url ? 'zoom-in' : 'default' }}
                                onClick={() => ev.url && setImgModal(ev.url)} alt="" />}
                          <div className="card-body p-1">
                            <div className="d-flex justify-content-between align-items-center">
                              <span className="badge bg-secondary-subtle text-secondary" style={{ fontSize: '10px' }}>{TIPO_EVIDENCIA[ev.tipo]}</span>
                              <button className="btn btn-sm text-danger p-0" onClick={async () => {
                                if (!(await confirmar('¿Eliminar evidencia?'))) return;
                                try { await apiFetch(`/api/evidencias/${ev.id}`, { method: 'DELETE' }); cargar(); } catch (e) { aviso(e.message, 'error'); }
                              }}><i className="bi bi-trash"></i></button>
                            </div>
                            <div className="text-muted" style={{ fontSize: '10px' }}>{fmtFechaHora(ev.creadoEn)}</div>
                          </div>
                        </div>
                      </div>
                    ))}
                    {evidencias.length === 0 && <div className="text-muted small">Sin evidencias todavía.</div>}
                  </div>
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button className="btn btn-outline-secondary" onClick={onClose}>Cerrar</button>
            </div>
          </div>
        </div>
      </div>

      {imgModal && (
        <>
          <div className="modal-backdrop fade show" style={{ zIndex: 1060 }} onClick={() => setImgModal(null)}></div>
          <div className="modal fade show d-block" style={{ zIndex: 1065 }} onClick={() => setImgModal(null)}>
            <div className="modal-dialog modal-dialog-centered modal-lg">
              <img src={imgModal} className="w-100 rounded" style={{ maxHeight: '80vh', objectFit: 'contain' }} alt="" />
            </div>
          </div>
        </>
      )}
    </>
  );
}
