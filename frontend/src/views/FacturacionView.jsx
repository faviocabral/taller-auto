import React, { useState } from 'react';
import { apiFetch } from '../api';
import { Paginador } from '../components/Paginador';
import { usePaginacion } from '../hooks/usePaginacion';
import { toast, aviso, confirmar } from '../utils/notify';
import { fmtGs, fmtFecha } from '../utils/estados';
import { pagarFactura, accionPago } from '../store';

const ESTADO_BADGE = {
  pendiente: 'bg-secondary', en_revision: 'bg-warning text-dark',
  confirmado: 'bg-success', rechazado: 'bg-danger',
};
const ESTADO_LABEL = { pendiente: 'Pendiente', en_revision: 'En revisión', confirmado: 'Pagado', rechazado: 'Rechazado' };
const VACIO = { clienteId: '', ordenId: '', monto: '', vencimiento: '', detalle: '' };

export const FacturacionView = ({ pagos, clientes, ordenes }) => {
  const [form, setForm] = useState(VACIO);
  const [filtroEstado, setFiltroEstado] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [cobro, setCobro] = useState(null); // pago a cobrar
  const [cobroForm, setCobroForm] = useState({ monto: '', metodo: 'efectivo' });
  const [comprobante, setComprobante] = useState(null); // url

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const recargar = () => window.dispatchEvent(new Event('taller:reload'));
  const ordenesDelCliente = ordenes.filter((o) => !form.clienteId || o.clienteId === Number(form.clienteId));

  const filtrados = pagos.filter((p) => {
    const cli = clientes.find((c) => c.id === p.clienteId);
    const texto = `${cli?.nombre || ''} ${cli?.apellido || ''} ${p.detalle || ''}`.toLowerCase();
    return texto.includes(busqueda.toLowerCase()) && (!filtroEstado || p.estado === filtroEstado);
  });
  const { pagina, totalPaginas, porPagina, desde, hasta, setPagina, setPorPagina } = usePaginacion(filtrados.length);
  const paginados = filtrados.slice(desde, hasta);

  const handleCrear = async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/api/pagos', { method: 'POST', body: JSON.stringify(form) });
      toast('Factura creada');
      setForm(VACIO); recargar();
    } catch (err) { aviso(err.message, 'error'); }
  };

  const verComprobante = async (p) => {
    try {
      const { url } = await apiFetch(`/api/pagos/${p.id}/comprobante`);
      setComprobante(url);
    } catch (err) { aviso(err.message, 'error'); }
  };

  const total = (k) => filtrados.reduce((a, p) => a + Number(p[k] || 0), 0);
  const saldoPago = (p) => Math.max(Number(p.monto) - Number(p.montoPagado), 0);

  return (
    <div className="row g-4">
      <div className="col-lg-4">
        <div className="card shadow-sm">
          <div className="card-header bg-white fw-bold">Nueva factura</div>
          <div className="card-body">
            <form onSubmit={handleCrear} className="vstack gap-2">
              <select className="form-select" value={form.clienteId} onChange={(e) => setForm({ ...form, clienteId: e.target.value, ordenId: '' })} required>
                <option value="">Cliente *</option>
                {clientes.map((c) => <option key={c.id} value={c.id}>{c.apellido}, {c.nombre}</option>)}
              </select>
              <select className="form-select" value={form.ordenId} onChange={set('ordenId')}>
                <option value="">Orden asociada (opcional)</option>
                {ordenesDelCliente.map((o) => <option key={o.id} value={o.id}>Orden #{o.id} — {o.vehiculo?.nombre}</option>)}
              </select>
              <input className="form-control" type="number" min="1" placeholder="Monto total Gs. *" value={form.monto} onChange={set('monto')} required />
              <label className="form-label small text-muted mb-0">Vencimiento</label>
              <input className="form-control" type="date" value={form.vencimiento} onChange={set('vencimiento')} />
              <input className="form-control" placeholder="Detalle (ej: factura orden #12)" value={form.detalle} onChange={set('detalle')} />
              <button className="btn btn-primary"><i className="bi bi-plus-lg me-1"></i>Crear factura</button>
            </form>
          </div>
        </div>
      </div>

      <div className="col-lg-8">
        <div className="card shadow-sm">
          <div className="card-header bg-white d-flex flex-wrap gap-2 justify-content-between align-items-center">
            <span className="fw-bold">Facturas y pagos</span>
            <div className="d-flex gap-2">
              <select className="form-select form-select-sm" style={{ maxWidth: '160px' }} value={filtroEstado} onChange={(e) => { setFiltroEstado(e.target.value); setPagina(1); }}>
                <option value="">Todos</option>
                {Object.entries(ESTADO_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
              <input className="form-control form-control-sm" style={{ maxWidth: '200px' }}
                placeholder="Buscar cliente..." value={busqueda} onChange={(e) => { setBusqueda(e.target.value); setPagina(1); }} />
            </div>
          </div>
          <div className="table-responsive">
            <table className="table table-hover mb-0 align-middle">
              <thead className="table-light">
                <tr><th>Cliente</th><th>Detalle</th><th className="text-end">Total</th><th className="text-end">Pagado</th><th className="text-end">Saldo</th><th>Estado</th><th className="text-end">Acciones</th></tr>
              </thead>
              <tbody>
                {paginados.length === 0 && <tr><td colSpan={7} className="text-center text-muted py-4">Sin facturas</td></tr>}
                {paginados.map((p) => {
                  const cli = clientes.find((c) => c.id === p.clienteId);
                  return (
                    <tr key={p.id}>
                      <td>
                        <div className="fw-semibold">{p.clienteNombre || `${cli?.apellido || ''}, ${cli?.nombre || ''}`}</div>
                        <div className="small text-muted">{fmtFecha(p.fechaPago)}{p.vencimiento ? ` · vence ${fmtFecha(p.vencimiento)}` : ''}</div>
                      </td>
                      <td className="small">
                        {p.detalle || (p.ordenId ? `Orden #${p.ordenId}` : '—')}
                        {p.nroComprobante && <div className="text-muted">Compr. {p.nroComprobante}{p.banco ? ` · ${p.banco}` : ''}</div>}
                      </td>
                      <td className="text-end">{fmtGs(p.monto)}</td>
                      <td className="text-end">{fmtGs(p.montoPagado)}</td>
                      <td className="text-end text-danger">{saldoPago(p) ? fmtGs(saldoPago(p)) : '—'}</td>
                      <td><span className={`badge ${ESTADO_BADGE[p.estado]}`}>{ESTADO_LABEL[p.estado]}</span></td>
                      <td className="text-end">
                        <div className="btn-group btn-group-sm">
                          {['pendiente', 'rechazado'].includes(p.estado) && (
                            <button className="btn btn-success" title="Registrar cobro"
                              onClick={() => { setCobro(p); setCobroForm({ monto: saldoPago(p), metodo: 'efectivo' }); }}>
                              <i className="bi bi-cash"></i>
                            </button>
                          )}
                          {p.comprobanteUrl && (
                            <button className="btn btn-outline-info" title="Ver comprobante" onClick={() => verComprobante(p)}>
                              <i className="bi bi-image"></i>
                            </button>
                          )}
                          {p.estado === 'en_revision' && <>
                            <button className="btn btn-outline-success" title="Confirmar" onClick={async () => {
                              const r = await accionPago('confirmar')(p.id);
                              if (r) toast('Pago confirmado');
                            }}><i className="bi bi-check-lg"></i></button>
                            <button className="btn btn-outline-danger" title="Rechazar" onClick={async () => {
                              if (!(await confirmar('¿Rechazar comprobante?'))) return;
                              const r = await accionPago('rechazar')(p.id);
                              if (r) toast('Comprobante rechazado');
                            }}><i className="bi bi-x-lg"></i></button>
                          </>}
                          {p.estado === 'confirmado' && (
                            <button className="btn btn-outline-secondary" title="Revertir" onClick={async () => {
                              if (!(await confirmar('¿Revertir el pago?', 'Vuelve a pendiente y anula los abonos.'))) return;
                              const r = await accionPago('revertir')(p.id);
                              if (r) toast('Pago revertido');
                            }}><i className="bi bi-arrow-counterclockwise"></i></button>
                          )}
                          <button className="btn btn-outline-danger" title="Eliminar" onClick={async () => {
                            if (!(await confirmar('¿Eliminar la factura?'))) return;
                            try { await apiFetch(`/api/pagos/${p.id}`, { method: 'DELETE' }); toast('Eliminada'); recargar(); }
                            catch (err) { aviso(err.message, 'error'); }
                          }}><i className="bi bi-trash"></i></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="table-light fw-bold">
                <tr><td colSpan={2} className="text-end">Totales:</td>
                  <td className="text-end">{fmtGs(total('monto'))}</td>
                  <td className="text-end">{fmtGs(total('montoPagado'))}</td>
                  <td className="text-end text-danger">{fmtGs(total('monto') - total('montoPagado'))}</td>
                  <td colSpan={2}></td></tr>
              </tfoot>
            </table>
          </div>
          <Paginador pagina={pagina} totalPaginas={totalPaginas} onChange={setPagina}
            desde={desde} hasta={hasta} total={filtrados.length}
            porPagina={porPagina} onPorPagina={setPorPagina} />
        </div>
      </div>

      {/* Modal cobro */}
      {cobro && (
        <>
          <div className="modal-backdrop fade show" onClick={() => setCobro(null)}></div>
          <div className="modal fade show d-block" tabIndex={-1}>
            <div className="modal-dialog modal-dialog-centered">
              <div className="modal-content">
                <div className="modal-header">
                  <h6 className="modal-title"><i className="bi bi-cash me-2"></i>Registrar cobro</h6>
                  <button className="btn-close" onClick={() => setCobro(null)}></button>
                </div>
                <div className="modal-body">
                  <div className="small text-muted mb-2">
                    Total {fmtGs(cobro.monto)} · Abonado {fmtGs(cobro.montoPagado)} · <b>Saldo {fmtGs(saldoPago(cobro))}</b>
                  </div>
                  <input className="form-control mb-2" type="number" min="1" max={saldoPago(cobro)}
                    value={cobroForm.monto} onChange={(e) => setCobroForm({ ...cobroForm, monto: e.target.value })} />
                  <select className="form-select" value={cobroForm.metodo} onChange={(e) => setCobroForm({ ...cobroForm, metodo: e.target.value })}>
                    <option value="efectivo">Efectivo</option><option value="transferencia">Transferencia</option>
                    <option value="tarjeta">Tarjeta</option><option value="otro">Otro</option>
                  </select>
                  {Number(cobroForm.monto) < saldoPago(cobro) && Number(cobroForm.monto) > 0 && (
                    <div className="alert alert-warning py-2 small mt-2 mb-0">
                      Cobro parcial — quedará un saldo de {fmtGs(saldoPago(cobro) - Number(cobroForm.monto))}
                    </div>
                  )}
                </div>
                <div className="modal-footer">
                  <button className="btn btn-outline-secondary" onClick={() => setCobro(null)}>Cancelar</button>
                  <button className="btn btn-success" onClick={async () => {
                    const r = await pagarFactura(cobro.id, Number(cobroForm.monto), cobroForm.metodo);
                    if (r) { toast(r.estado === 'confirmado' ? 'Pagado completo' : 'Abono registrado'); setCobro(null); }
                  }}>Registrar</button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Modal comprobante */}
      {comprobante && (
        <>
          <div className="modal-backdrop fade show" onClick={() => setComprobante(null)}></div>
          <div className="modal fade show d-block" onClick={() => setComprobante(null)}>
            <div className="modal-dialog modal-dialog-centered modal-lg">
              <div className="modal-content">
                <div className="modal-header"><h6 className="modal-title">Comprobante</h6><button className="btn-close" onClick={() => setComprobante(null)}></button></div>
                <div className="modal-body text-center"><img src={comprobante} className="img-fluid" style={{ maxHeight: '70vh' }} alt="Comprobante" /></div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
