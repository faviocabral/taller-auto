import React, { useEffect, useState } from 'react';
import { apiFetch, apiFetchForm } from '../api';
import { toast, aviso, confirmar } from '../utils/notify';
import { Navbar } from '../components/Navbar';
import { ESTADO_ORDEN, TIPO_EVIDENCIA, fmtGs, fmtFecha, fmtFechaHora } from '../utils/estados';

const ESTADO_PAGO = { pendiente: ['Pendiente', 'bg-secondary'], en_revision: ['En revisión', 'bg-warning text-dark'], confirmado: ['Pagado', 'bg-success'], rechazado: ['Rechazado', 'bg-danger'] };

export default function ClienteView({ usuario, onLogout }) {
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('orden');
  const [error, setError] = useState('');

  const cargar = () => apiFetch('/api/cliente/resumen').then(setData).catch((e) => setError(e.message));
  useEffect(() => { cargar(); }, []);

  if (error) return (
    <div className="min-vh-100 d-flex align-items-center justify-content-center bg-light">
      <div className="alert alert-danger">{error}</div>
    </div>
  );
  if (!data) return (
    <div className="min-vh-100 d-flex align-items-center justify-content-center bg-light">
      <div className="spinner-border text-primary" />
    </div>
  );

  const { vehiculos, ordenes, ordenActiva, presupuesto, seguimiento, evidencias, pagos } = data;

  return (
    <div className="min-vh-100 bg-light">
      <Navbar usuario={usuario} onLogout={onLogout} onToggleSidebar={() => {}} />
      <div className="container py-4" style={{ maxWidth: '1000px' }}>
        <h5 className="fw-bold mb-3"><i className="bi bi-person-circle me-2"></i>Hola, {usuario.nombre || usuario.usuario}</h5>

        <ul className="nav nav-pills mb-3">
          {[['orden', 'Mi orden'], ['pagos', 'Pagos'], ['historial', 'Historial'], ['consulta', 'Consultar']].map(([k, l]) => (
            <li className="nav-item" key={k}>
              <button className={`nav-link ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>{l}</button>
            </li>
          ))}
        </ul>

        {tab === 'orden' && <TabOrden orden={ordenActiva} presupuesto={presupuesto} seguimiento={seguimiento} evidencias={evidencias} vehiculos={vehiculos} recargar={cargar} />}
        {tab === 'pagos' && <TabPagos pagos={pagos} recargar={cargar} />}
        {tab === 'historial' && <TabHistorial ordenes={ordenes.filter((o) => !ordenActiva || o.id !== ordenActiva.id)} />}
        {tab === 'consulta' && <TabConsulta />}
      </div>
    </div>
  );
}

function TabOrden({ orden, presupuesto, seguimiento, evidencias, vehiculos, recargar }) {
  const [img, setImg] = useState(null);
  const [responder, setResponder] = useState(null);

  if (!orden) return (
    <div className="card shadow-sm"><div className="card-body text-center py-5 text-muted">
      <i className="bi bi-tools fs-1 d-block mb-2"></i>
      No tenés ningún vehículo en el taller en este momento.
    </div></div>
  );

  const cfg = ESTADO_ORDEN[orden.estado];
  const vehiculo = vehiculos.find((v) => v.id === orden.vehiculoId);

  const responderPresupuesto = async (respuesta) => {
    if (!(await confirmar(`¿${respuesta === 'aprobado' ? 'Aprobar' : 'Rechazar'} el presupuesto?`))) return;
    try {
      await apiFetch(`/api/presupuestos/${presupuesto.id}/responder`, { method: 'POST', body: JSON.stringify({ respuesta }) });
      toast(respuesta === 'aprobado' ? 'Presupuesto aprobado' : 'Presupuesto rechazado');
      recargar();
    } catch (e) { aviso(e.message, 'error'); }
  };

  return (
    <div className="row g-3">
      <div className="col-lg-8">
        <div className="card shadow-sm mb-3">
          <div className="card-body">
            <div className="d-flex justify-content-between align-items-start mb-2">
              <div>
                <h6 className="fw-bold mb-0">Orden #{orden.id} — {vehiculo ? `${vehiculo.marca} ${vehiculo.modelo}` : orden.vehiculo?.nombre}</h6>
                <div className="small text-muted">{orden.motivo}</div>
              </div>
              <span className={`badge ${cfg.badge}`}>{cfg.label}</span>
            </div>
            {orden.mecanico?.nombre && <div className="small text-muted"><i className="bi bi-person-gear me-1"></i>Mecánico: {orden.mecanico.nombre}</div>}
            <div className="small text-muted"><i className="bi bi-calendar me-1"></i>Ingresó: {fmtFechaHora(orden.fechaRecepcion)}</div>
          </div>
        </div>

        {presupuesto && presupuesto.estado === 'enviado' && (
          <div className="card shadow-sm border-info mb-3">
            <div className="card-header bg-info-subtle fw-bold"><i className="bi bi-file-earmark-text me-2"></i>Presupuesto pendiente de tu aprobación</div>
            <div className="card-body">
              <table className="table table-sm mb-2">
                <tbody>
                  {presupuesto.items.map((i) => (
                    <tr key={i.id}><td>{i.descripcion}</td><td className="text-end small">{i.cantidad} × {fmtGs(i.precioUnit)}</td><td className="text-end">{fmtGs(i.cantidad * i.precioUnit)}</td></tr>
                  ))}
                  <tr className="fw-bold"><td colSpan={2} className="text-end">Total</td><td className="text-end">{fmtGs(presupuesto.total)}</td></tr>
                </tbody>
              </table>
              {presupuesto.nota && <div className="small text-muted mb-2">{presupuesto.nota}</div>}
              <div className="d-flex gap-2">
                <button className="btn btn-success flex-grow-1" onClick={() => responderPresupuesto('aprobado')}>
                  <i className="bi bi-check-lg me-1"></i>Aprobar presupuesto
                </button>
                <button className="btn btn-outline-danger" onClick={() => responderPresupuesto('rechazado')}>Rechazar</button>
              </div>
            </div>
          </div>
        )}
        {presupuesto && presupuesto.estado === 'aprobado' && (
          <div className="alert alert-success small"><i className="bi bi-check-circle me-1"></i>Presupuesto aprobado — {fmtGs(presupuesto.total)}</div>
        )}

        <div className="card shadow-sm">
          <div className="card-header bg-white fw-bold">Evidencias</div>
          <div className="card-body">
            <div className="row g-2">
              {evidencias.map((ev) => (
                <div key={ev.id} className="col-4 col-md-3">
                  {ev.url && /\.(mp4|mov|webm)$/i.test(ev.url.split('?')[0])
                    ? <video src={ev.url} controls className="w-100 rounded border" style={{ height: '100px', objectFit: 'cover' }} />
                    : <img src={ev.url || ''} className="w-100 rounded border" style={{ height: '100px', objectFit: 'cover', cursor: 'zoom-in' }}
                        onClick={() => ev.url && setImg(ev.url)} alt="" />}
                  <div className="text-muted" style={{ fontSize: '10px' }}>{TIPO_EVIDENCIA[ev.tipo]} · {fmtFecha(ev.creadoEn)}</div>
                </div>
              ))}
              {evidencias.length === 0 && <div className="text-muted small">El taller aún no subió evidencias.</div>}
            </div>
          </div>
        </div>
      </div>

      <div className="col-lg-4">
        <div className="card shadow-sm">
          <div className="card-header bg-white fw-bold"><i className="bi bi-clock-history me-2"></i>Seguimiento</div>
          <div className="card-body vstack gap-2" style={{ maxHeight: '60vh', overflowY: 'auto' }}>
            {seguimiento.map((s) => (
              <div key={s.id} className="d-flex gap-2 align-items-start border-bottom pb-2">
                <span className={`badge ${ESTADO_ORDEN[s.estado]?.badge || 'bg-secondary'}`} style={{ minWidth: '80px', fontSize: '10px' }}>
                  {ESTADO_ORDEN[s.estado]?.label || s.estado}
                </span>
                <div>
                  <div className="small">{s.nota || 'Cambio de estado'}</div>
                  <div className="text-muted" style={{ fontSize: '10px' }}>{fmtFechaHora(s.creadoEn)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {img && (
        <>
          <div className="modal-backdrop fade show" onClick={() => setImg(null)}></div>
          <div className="modal fade show d-block" onClick={() => setImg(null)}>
            <div className="modal-dialog modal-dialog-centered modal-lg">
              <img src={img} className="w-100 rounded" style={{ maxHeight: '80vh', objectFit: 'contain' }} alt="" />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function TabPagos({ pagos, recargar }) {
  const [subiendo, setSubiendo] = useState(null);
  const [comprobante, setComprobante] = useState(null);

  const subir = async (pago, archivo) => {
    setSubiendo(pago.id);
    try {
      const fd = new FormData();
      fd.append('archivo', archivo);
      fd.append('pagoId', String(pago.id));
      await apiFetchForm('/api/cliente/pago', fd);
      toast('Comprobante enviado — el taller lo revisará');
      recargar();
    } catch (e) { aviso(e.message, 'error'); }
    finally { setSubiendo(null); }
  };

  const verComprobante = async (p) => {
    try {
      const { url } = await apiFetch(`/api/pagos/${p.id}/comprobante`);
      setComprobante(url);
    } catch (e) { aviso(e.message, 'error'); }
  };

  const pendientes = pagos.filter((p) => ['pendiente', 'en_revision', 'rechazado'].includes(p.estado));
  const resto = pagos.filter((p) => !pendientes.includes(p));
  const ordenados = [...pendientes, ...resto];

  return (
    <div className="card shadow-sm">
      <div className="card-header bg-white fw-bold">Mis facturas</div>
      <div className="table-responsive">
        <table className="table table-hover mb-0 align-middle">
          <thead className="table-light"><tr><th>Factura</th><th className="text-end">Total</th><th className="text-end">Pagado</th><th className="text-end">Saldo</th><th>Estado</th><th className="text-end">Comprobante</th></tr></thead>
          <tbody>
            {ordenados.length === 0 && <tr><td colSpan={6} className="text-center text-muted py-4">Sin facturas</td></tr>}
            {ordenados.map((p) => {
              const [label, badge] = ESTADO_PAGO[p.estado] || [p.estado, 'bg-secondary'];
              const saldo = Math.max(Number(p.monto) - Number(p.montoPagado), 0);
              return (
                <tr key={p.id}>
                  <td>
                    <div className="fw-semibold">{p.detalle || `Factura #${p.id}`}</div>
                    <div className="small text-muted">{fmtFecha(p.fechaPago)}{p.vencimiento ? ` · vence ${fmtFecha(p.vencimiento)}` : ''}</div>
                  </td>
                  <td className="text-end">{fmtGs(p.monto)}</td>
                  <td className="text-end">{fmtGs(p.montoPagado)}</td>
                  <td className="text-end text-danger">{saldo ? fmtGs(saldo) : '—'}</td>
                  <td><span className={`badge ${badge}`}>{label}</span></td>
                  <td className="text-end">
                    <div className="btn-group btn-group-sm">
                      {['pendiente', 'rechazado'].includes(p.estado) && (
                        <label className={`btn btn-primary ${subiendo === p.id ? 'disabled' : ''}`}>
                          {subiendo === p.id ? <span className="spinner-border spinner-border-sm"></span> : <><i className="bi bi-upload me-1"></i>Subir</>}
                          <input type="file" accept="image/*,.pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) subir(p, f); }} />
                        </label>
                      )}
                      {p.comprobanteUrl && <button className="btn btn-outline-info" onClick={() => verComprobante(p)}><i className="bi bi-image"></i></button>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {comprobante && (
        <>
          <div className="modal-backdrop fade show" onClick={() => setComprobante(null)}></div>
          <div className="modal fade show d-block" onClick={() => setComprobante(null)}>
            <div className="modal-dialog modal-dialog-centered modal-lg">
              <div className="modal-content"><div className="modal-body text-center p-2"><img src={comprobante} className="img-fluid" style={{ maxHeight: '70vh' }} alt="" /></div></div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function TabHistorial({ ordenes }) {
  const [expandida, setExpandida] = useState(null);
  const [seg, setSeg] = useState([]);
  const [evs, setEvs] = useState([]);

  const abrir = async (o) => {
    if (expandida === o.id) { setExpandida(null); return; }
    setExpandida(o.id);
    try {
      const [s, e] = await Promise.all([
        apiFetch(`/api/cliente/ordenes/${o.id}/seguimiento`),
        apiFetch(`/api/cliente/ordenes/${o.id}/evidencias`),
      ]);
      setSeg(s); setEvs(e);
    } catch (e) { aviso(e.message, 'error'); }
  };

  return (
    <div className="vstack gap-2">
      {ordenes.length === 0 && <div className="card shadow-sm"><div className="card-body text-center text-muted py-4">Sin historial todavía.</div></div>}
      {ordenes.map((o) => (
        <div className="card shadow-sm" key={o.id}>
          <div className="card-body py-2" style={{ cursor: 'pointer' }} onClick={() => abrir(o)}>
            <div className="d-flex justify-content-between align-items-center">
              <div>
                <span className="fw-bold">Orden #{o.id}</span> — {o.vehiculo?.nombre} {o.vehiculo?.patente && `· ${o.vehiculo.patente}`}
                <div className="small text-muted">{o.motivo} · {fmtFecha(o.fechaRecepcion)}</div>
              </div>
              <span className={`badge ${ESTADO_ORDEN[o.estado]?.badge}`}>{ESTADO_ORDEN[o.estado]?.label}</span>
            </div>
            {expandida === o.id && (
              <div className="mt-3 border-top pt-2">
                {evs.length > 0 && (
                  <div className="d-flex gap-2 flex-wrap mb-2">
                    {evs.map((ev) => ev.url && <img key={ev.id} src={ev.url} className="rounded border" style={{ height: '80px', width: '100px', objectFit: 'cover' }} alt="" />)}
                  </div>
                )}
                {seg.map((s) => (
                  <div key={s.id} className="d-flex gap-2 small border-bottom py-1">
                    <span className={`badge ${ESTADO_ORDEN[s.estado]?.badge || 'bg-secondary'}`}>{ESTADO_ORDEN[s.estado]?.label || s.estado}</span>
                    <span className="flex-grow-1">{s.nota || ''}</span>
                    <span className="text-muted" style={{ fontSize: '10px' }}>{fmtFecha(s.creadoEn)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function TabConsulta() {
  const [pregunta, setPregunta] = useState('');
  const [historial, setHistorial] = useState([]);
  const [cargando, setCargando] = useState(false);

  const consultar = async (e) => {
    e.preventDefault();
    if (!pregunta.trim()) return;
    const q = pregunta.trim();
    setPregunta('');
    setHistorial((h) => [...h, { q, r: null }]);
    setCargando(true);
    try {
      const { respuesta } = await apiFetch('/api/cliente/consulta', { method: 'POST', body: JSON.stringify({ pregunta: q }) });
      setHistorial((h) => h.map((x, i) => (i === h.length - 1 ? { q, r: respuesta } : x)));
    } catch (err) {
      setHistorial((h) => h.map((x, i) => (i === h.length - 1 ? { q, r: err.message } : x)));
    } finally { setCargando(false); }
  };

  return (
    <div className="card shadow-sm">
      <div className="card-header bg-white fw-bold"><i className="bi bi-chat-dots me-2"></i>Consultá sobre tu vehículo</div>
      <div className="card-body vstack gap-2" style={{ maxHeight: '50vh', overflowY: 'auto' }}>
        {historial.length === 0 && (
          <div className="text-muted small">Ejemplos: "¿En qué estado está mi auto?", "¿Qué trabajos le hicieron?", "¿Cuándo ingresó?"</div>
        )}
        {historial.map((x, i) => (
          <div key={i}>
            <div className="d-flex justify-content-end"><div className="bg-primary text-white rounded p-2 small" style={{ maxWidth: '80%' }}>{x.q}</div></div>
            <div className="d-flex mt-1"><div className="bg-white border rounded p-2 small" style={{ maxWidth: '80%' }}>
              {x.r === null ? <span className="spinner-border spinner-border-sm"></span> : x.r}
            </div></div>
          </div>
        ))}
      </div>
      <div className="card-footer bg-white">
        <form onSubmit={consultar} className="d-flex gap-2">
          <input className="form-control" placeholder="Escribí tu consulta..." value={pregunta} onChange={(e) => setPregunta(e.target.value)} disabled={cargando} />
          <button className="btn btn-primary" disabled={cargando || !pregunta.trim()}><i className="bi bi-send"></i></button>
        </form>
      </div>
    </div>
  );
}
