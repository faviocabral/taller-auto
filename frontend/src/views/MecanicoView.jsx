import React, { useEffect, useState } from 'react';
import { apiFetch, apiFetchForm } from '../api';
import { toast, aviso } from '../utils/notify';
import { Navbar } from '../components/Navbar';
import { ESTADO_ORDEN, ESTADO_TRABAJO, PRIORIDAD, TIPO_EVIDENCIA, fmtFechaHora } from '../utils/estados';

export default function MecanicoView({ usuario, onLogout }) {
  const [ordenes, setOrdenes] = useState(null);
  const [detalle, setDetalle] = useState(null);
  const [seguimiento, setSeguimiento] = useState([]);
  const [evidencias, setEvidencias] = useState([]);
  const [trabajos, setTrabajos] = useState([]);
  const [trabajoEv, setTrabajoEv] = useState('');
  const [nota, setNota] = useState('');
  const [subiendo, setSubiendo] = useState(false);
  const [tipoEv, setTipoEv] = useState('trabajo');
  const [error, setError] = useState('');

  const cargar = () => apiFetch('/api/mecanico/ordenes').then(setOrdenes).catch((e) => setError(e.message));
  useEffect(() => { cargar(); }, []);

  const abrir = async (o) => {
    setDetalle(o);
    try {
      const [s, e, t] = await Promise.all([
        apiFetch(`/api/ordenes/${o.id}/seguimiento`),
        apiFetch(`/api/ordenes/${o.id}/evidencias`),
        apiFetch(`/api/ordenes/${o.id}/trabajos`),
      ]);
      setSeguimiento(s); setEvidencias(e); setTrabajos(t);
    } catch (err) { aviso(err.message, 'error'); }
  };

  const evento = async (trabajo, ev) => {
    try {
      await apiFetch(`/api/trabajos/${trabajo.id}/evento`, { method: 'POST', body: JSON.stringify({ evento: ev, nota: nota || null }) });
      toast(`«${trabajo.descripcion}» ${ev === 'inicio' ? 'iniciado' : ev === 'pausa' ? 'pausado' : ev === 'reanudar' ? 'reanudado' : 'terminado'}`);
      setNota('');
      abrir(detalle);
    } catch (e) { aviso(e.message, 'error'); }
  };

  const accion = async (estado, notaTxt) => {
    try {
      await apiFetch(`/api/ordenes/${detalle.id}/estado`, { method: 'PUT', body: JSON.stringify({ estado, nota: notaTxt }) });
      toast(`Orden → ${ESTADO_ORDEN[estado].label}`);
      setNota('');
      cargar();
      abrir({ ...detalle, estado });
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
      if (trabajoEv) fd.append('trabajoId', trabajoEv);
      await apiFetchForm(`/api/ordenes/${detalle.id}/evidencias`, fd);
      toast('Evidencia subida');
      abrir(detalle);
    } catch (err) { aviso(err.message, 'error'); }
    finally { setSubiendo(false); }
  };

  if (error) return <div className="min-vh-100 d-flex align-items-center justify-content-center bg-light"><div className="alert alert-danger">{error}</div></div>;

  return (
    <div className="min-vh-100 bg-light">
      <Navbar usuario={usuario} onLogout={onLogout} onToggleSidebar={() => {}} />
      <div className="container py-4" style={{ maxWidth: '1000px' }}>
        <h5 className="fw-bold mb-3"><i className="bi bi-wrench me-2"></i>Mis trabajos</h5>

        {!ordenes && <div className="text-center py-5"><div className="spinner-border text-primary" /></div>}
        {ordenes && ordenes.length === 0 && (
          <div className="card shadow-sm"><div className="card-body text-center text-muted py-5">No tenés órdenes asignadas en este momento.</div></div>
        )}

        <div className="row g-3">
          {ordenes?.map((o) => (
            <div key={o.id} className="col-md-6">
              <div className="card shadow-sm h-100" style={{ cursor: 'pointer' }} onClick={() => abrir(o)}>
                <div className="card-body">
                  <div className="d-flex justify-content-between align-items-start">
                    <div>
                      <span className="fw-bold">#{o.id} {o.vehiculo?.nombre}</span>
                      {o.vehiculo?.patente && <span className="badge bg-dark ms-2">{o.vehiculo.patente}</span>}
                      <div className="small text-muted">{o.cliente?.nombre}</div>
                    </div>
                    <span className={`badge ${ESTADO_ORDEN[o.estado]?.badge}`}>{ESTADO_ORDEN[o.estado]?.label}</span>
                  </div>
                  <div className="small mt-1">{o.motivo}</div>
                  <div className="d-flex justify-content-between align-items-center mt-2">
                    <span className={`badge ${PRIORIDAD[o.prioridad]?.badge}`}>{o.prioridad}</span>
                    <span className="text-muted small">{fmtFechaHora(o.fechaRecepcion)}</span>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {detalle && (
        <>
          <div className="modal-backdrop fade show" onClick={() => setDetalle(null)}></div>
          <div className="modal fade show d-block">
            <div className="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
              <div className="modal-content">
                <div className="modal-header">
                  <h6 className="modal-title">Orden #{detalle.id} — {detalle.vehiculo?.nombre}
                    <span className={`badge ${ESTADO_ORDEN[detalle.estado]?.badge} ms-2`}>{ESTADO_ORDEN[detalle.estado]?.label}</span>
                  </h6>
                  <button className="btn-close" onClick={() => setDetalle(null)}></button>
                </div>
                <div className="modal-body">
                  <div className="small text-muted mb-3">{detalle.motivo} {detalle.observaciones ? `· ${detalle.observaciones}` : ''}</div>

                  {/* Trabajos asignados */}
                  {trabajos.length > 0 && (
                    <div className="mb-3">
                      <div className="fw-bold small text-muted mb-1">Mis trabajos en esta orden</div>
                      <div className="vstack gap-2">
                        {trabajos.map((t) => {
                          const cfg = ESTADO_TRABAJO[t.estado] || { label: t.estado, badge: 'bg-secondary' };
                          return (
                            <div key={t.id} className="border rounded p-2">
                              <div className="d-flex justify-content-between align-items-center">
                                <div>
                                  <span className="small fw-semibold">{t.descripcion}</span>
                                  {t.equipo?.nombre && <span className="badge bg-light text-dark border ms-2"><i className="bi bi-diagram-3 me-1"></i>{t.equipo.nombre}</span>}
                                </div>
                                <span className={`badge ${cfg.badge}`}>{cfg.label}</span>
                              </div>
                              <div className="d-flex flex-wrap gap-2 mt-2">
                                {t.estado === 'pendiente' && (
                                  <button className="btn btn-sm btn-warning" onClick={() => evento(t, 'inicio')}>
                                    <i className="bi bi-play-fill me-1"></i>Iniciar
                                  </button>
                                )}
                                {t.estado === 'en_curso' && <>
                                  <button className="btn btn-sm btn-secondary" onClick={() => evento(t, 'pausa')}>
                                    <i className="bi bi-pause-fill me-1"></i>Pausar
                                  </button>
                                  <button className="btn btn-sm btn-success" onClick={() => evento(t, 'fin')}>
                                    <i className="bi bi-check-lg me-1"></i>Terminar
                                  </button>
                                </>}
                                {t.estado === 'pausado' && <>
                                  <button className="btn btn-sm btn-warning" onClick={() => evento(t, 'reanudar')}>
                                    <i className="bi bi-play-fill me-1"></i>Reanudar
                                  </button>
                                  <button className="btn btn-sm btn-success" onClick={() => evento(t, 'fin')}>
                                    <i className="bi bi-check-lg me-1"></i>Terminar
                                  </button>
                                </>}
                                <span className="small text-muted ms-auto">
                                  {t.iniciadoEn && <span title="Iniciado"><i className="bi bi-clock me-1"></i>{fmtFechaHora(t.iniciadoEn)}</span>}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Acciones de trabajo */}
                  <div className="d-flex flex-wrap gap-2 mb-3">
                    {['aprobado', 'pausado'].includes(detalle.estado) && (
                      <button className="btn btn-warning" onClick={() => accion('en_trabajo', nota || 'Trabajo iniciado')}>
                        <i className="bi bi-play-fill me-1"></i>{detalle.estado === 'pausado' ? 'Reanudar' : 'Iniciar trabajo'}
                      </button>
                    )}
                    {detalle.estado === 'en_trabajo' && <>
                      <button className="btn btn-secondary" onClick={() => accion('pausado', nota || 'Trabajo pausado')}>
                        <i className="bi bi-pause-fill me-1"></i>Pausar
                      </button>
                      <button className="btn btn-success" onClick={() => accion('terminado', nota || 'Trabajo terminado')}>
                        <i className="bi bi-check-lg me-1"></i>Terminar
                      </button>
                    </>}
                    <input className="form-control form-control-sm flex-grow-1" style={{ minWidth: '180px' }}
                      placeholder="Nota (opcional)..." value={nota} onChange={(e) => setNota(e.target.value)} />
                  </div>

                  {/* Subir evidencia */}
                  <div className="d-flex gap-2 align-items-center mb-3">
                    <select className="form-select form-select-sm" style={{ maxWidth: '160px' }} value={tipoEv} onChange={(e) => setTipoEv(e.target.value)}>
                      {Object.entries(TIPO_EVIDENCIA).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                    {trabajos.length > 0 && (
                      <select className="form-select form-select-sm" style={{ maxWidth: '190px' }} value={trabajoEv} onChange={(e) => setTrabajoEv(e.target.value)}>
                        <option value="">Sin trabajo vinculado</option>
                        {trabajos.map((t) => <option key={t.id} value={t.id}>{t.descripcion}</option>)}
                      </select>
                    )}
                    <label className={`btn btn-sm btn-primary ${subiendo ? 'disabled' : ''}`}>
                      {subiendo ? <span className="spinner-border spinner-border-sm"></span> : <><i className="bi bi-camera me-1"></i>Subir foto</>}
                      <input type="file" accept="image/*,video/*" hidden onChange={subirEvidencia} disabled={subiendo} />
                    </label>
                  </div>

                  <div className="row g-2 mb-3">
                    {evidencias.map((ev) => (
                      <div key={ev.id} className="col-3">
                        {ev.url && /\.(mp4|mov|webm)$/i.test(ev.url.split('?')[0])
                          ? <video src={ev.url} controls className="w-100 rounded border" style={{ height: '80px', objectFit: 'cover' }} />
                          : <img src={ev.url || ''} className="w-100 rounded border" style={{ height: '80px', objectFit: 'cover' }} alt="" />}
                        <div className="text-muted" style={{ fontSize: '10px' }}>{TIPO_EVIDENCIA[ev.tipo]}</div>
                      </div>
                    ))}
                  </div>

                  <div className="fw-bold small text-muted mb-1">Seguimiento</div>
                  <div className="vstack gap-1">
                    {seguimiento.map((s) => (
                      <div key={s.id} className="d-flex gap-2 small border-bottom py-1">
                        <span className={`badge ${ESTADO_ORDEN[s.estado]?.badge || 'bg-secondary'}`}>{ESTADO_ORDEN[s.estado]?.label || s.estado}</span>
                        <span className="flex-grow-1">{s.nota || ''}</span>
                        <span className="text-muted" style={{ fontSize: '10px' }}>{fmtFechaHora(s.creadoEn)}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="modal-footer"><button className="btn btn-outline-secondary" onClick={() => setDetalle(null)}>Cerrar</button></div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
