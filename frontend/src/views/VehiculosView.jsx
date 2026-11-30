import React, { useState } from 'react';
import { apiFetch, apiFetchForm } from '../api';
import { Paginador } from '../components/Paginador';
import { usePaginacion } from '../hooks/usePaginacion';
import { toast, aviso, confirmar } from '../utils/notify';
import { fmtFechaHora } from '../utils/estados';

const VACIO = { clienteId: '', marca: '', modelo: '', anio: '', patente: '', color: '', chasis: '', km: '' };

export const VehiculosView = ({ vehiculos, clientes }) => {
  const [busqueda, setBusqueda] = useState('');
  const [filtroCliente, setFiltroCliente] = useState('');
  const [form, setForm] = useState(VACIO);
  const [editando, setEditando] = useState(null);
  const [leyendoDoc, setLeyendoDoc] = useState(false);
  const [historialDe, setHistorialDe] = useState(null);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const recargar = () => window.dispatchEvent(new Event('taller:reload'));
  const nombreCliente = (id) => clientes.find((c) => c.id === id)?.apellido + ', ' + clientes.find((c) => c.id === id)?.nombre || '—';

  const filtrados = vehiculos.filter((v) => {
    const texto = `${v.marca} ${v.modelo} ${v.patente || ''} ${v.chasis || ''}`.toLowerCase();
    return texto.includes(busqueda.toLowerCase()) && (!filtroCliente || v.clienteId === Number(filtroCliente));
  });

  const { pagina, totalPaginas, porPagina, desde, hasta, setPagina, setPorPagina } = usePaginacion(filtrados.length);
  const paginados = filtrados.slice(desde, hasta);

  const handleGuardar = async (e) => {
    e.preventDefault();
    try {
      if (editando) {
        await apiFetch(`/api/vehiculos/${editando.id}`, { method: 'PUT', body: JSON.stringify(form) });
        toast('Vehículo actualizado');
      } else {
        await apiFetch('/api/vehiculos', { method: 'POST', body: JSON.stringify(form) });
        toast('Vehículo agregado');
      }
      recargar(); setForm(VACIO); setEditando(null);
    } catch (err) { aviso(err.message, 'error'); }
  };

  const handleLeerDoc = async (e) => {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo) return;
    setLeyendoDoc(true);
    try {
      const fd = new FormData();
      fd.append('archivo', archivo);
      const datos = await apiFetchForm('/api/vehiculos/leer-doc', fd);
      setForm((f) => ({
        ...f,
        marca: datos.marca || f.marca, modelo: datos.modelo || f.modelo,
        anio: datos.anio || f.anio, patente: datos.patente || f.patente,
        chasis: datos.chasis || f.chasis, color: datos.color || f.color,
      }));
      toast('Datos leídos del documento — revisalos antes de guardar');
    } catch (err) { aviso(err.message, 'error'); }
    finally { setLeyendoDoc(false); }
  };

  return (
    <div className="row g-4">
      <div className="col-lg-4">
        <div className="card shadow-sm">
          <div className="card-header bg-white fw-bold">{editando ? 'Editar vehículo' : 'Nuevo vehículo'}</div>
          <div className="card-body">
            <form onSubmit={handleGuardar} className="vstack gap-2">
              <select className="form-select" value={form.clienteId} onChange={set('clienteId')} required>
                <option value="">Cliente *</option>
                {clientes.filter((c) => c.activo).map((c) => <option key={c.id} value={c.id}>{c.apellido}, {c.nombre}</option>)}
              </select>
              <div className="d-flex gap-2">
                <input className="form-control" placeholder="Marca *" value={form.marca} onChange={set('marca')} required />
                <input className="form-control" placeholder="Modelo *" value={form.modelo} onChange={set('modelo')} required />
              </div>
              <div className="d-flex gap-2">
                <input className="form-control" type="number" placeholder="Año" value={form.anio} onChange={set('anio')} />
                <input className="form-control" placeholder="Patente" value={form.patente} onChange={set('patente')} />
              </div>
              <div className="d-flex gap-2">
                <input className="form-control" placeholder="Color" value={form.color} onChange={set('color')} />
                <input className="form-control" type="number" placeholder="Km" value={form.km} onChange={set('km')} />
              </div>
              <input className="form-control" placeholder="Chasis / VIN" value={form.chasis} onChange={set('chasis')} />

              <label className={`btn btn-outline-info btn-sm d-flex align-items-center justify-content-center gap-2 ${leyendoDoc ? 'disabled' : ''}`}>
                {leyendoDoc
                  ? <><span className="spinner-border spinner-border-sm"></span> Leyendo documento...</>
                  : <><i className="bi bi-camera"></i> Autocompletar desde habilitación / cédula</>}
                <input type="file" accept="image/*,.pdf" hidden onChange={handleLeerDoc} disabled={leyendoDoc} />
              </label>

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
          <div className="card-header bg-white d-flex flex-wrap gap-2 justify-content-between align-items-center">
            <span className="fw-bold">Vehículos</span>
            <div className="d-flex gap-2">
              <select className="form-select form-select-sm" style={{ maxWidth: '220px' }}
                value={filtroCliente} onChange={(e) => { setFiltroCliente(e.target.value); setPagina(1); }}>
                <option value="">Todos los clientes</option>
                {clientes.map((c) => <option key={c.id} value={c.id}>{c.apellido}, {c.nombre}</option>)}
              </select>
              <input className="form-control form-control-sm" style={{ maxWidth: '200px' }}
                placeholder="Buscar marca/patente..." value={busqueda} onChange={(e) => { setBusqueda(e.target.value); setPagina(1); }} />
            </div>
          </div>
          <div className="table-responsive">
            <table className="table table-hover mb-0 align-middle">
              <thead className="table-light">
                <tr><th>Vehículo</th><th>Patente</th><th>Cliente</th><th>Km</th><th className="text-end">Acciones</th></tr>
              </thead>
              <tbody>
                {paginados.length === 0 && <tr><td colSpan={5} className="text-center text-muted py-4">Sin vehículos</td></tr>}
                {paginados.map((v) => (
                  <tr key={v.id}>
                    <td>
                      <div className="fw-semibold">{v.marca} {v.modelo} {v.anio ? `(${v.anio})` : ''}</div>
                      <div className="small text-muted">{v.color || ''} {v.chasis ? `· ${v.chasis}` : ''}</div>
                    </td>
                    <td><span className="badge bg-dark">{v.patente || 's/p'}</span></td>
                    <td>{v.clienteNombre || nombreCliente(v.clienteId)}</td>
                    <td>{v.km ? `${v.km.toLocaleString('es-PY')} km` : '—'}</td>
                    <td className="text-end">
                      <div className="btn-group btn-group-sm">
                        <button className="btn btn-outline-primary" onClick={() => { setEditando(v); setForm({ clienteId: v.clienteId, marca: v.marca, modelo: v.modelo, anio: v.anio || '', patente: v.patente || '', color: v.color || '', chasis: v.chasis || '', km: v.km || '' }); }}>
                          <i className="bi bi-pencil"></i>
                        </button>
                        <button className="btn btn-outline-secondary" title="Historial de propietarios / transferir"
                          onClick={() => setHistorialDe(v)}>
                          <i className="bi bi-arrow-left-right"></i>
                        </button>
                        <button className="btn btn-outline-danger" onClick={async () => {
                          if (!(await confirmar(`¿Eliminar ${v.marca} ${v.modelo}?`, 'Se borrarán sus órdenes y evidencias.'))) return;
                          try { await apiFetch(`/api/vehiculos/${v.id}`, { method: 'DELETE' }); toast('Eliminado'); recargar(); }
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
          <Paginador pagina={pagina} totalPaginas={totalPaginas} onChange={setPagina}
            desde={desde} hasta={hasta} total={filtrados.length}
            porPagina={porPagina} onPorPagina={setPorPagina} />
        </div>
      </div>

      {historialDe && (
        <HistorialVehiculo vehiculo={historialDe} clientes={clientes}
          onClose={() => setHistorialDe(null)} recargar={recargar} />
      )}
    </div>
  );
};

// ── Modal: historial de propietarios + transferencia de dueño ──
function HistorialVehiculo({ vehiculo, clientes, onClose, recargar }) {
  const [propietarios, setPropietarios] = useState(null);
  const [nuevoCliente, setNuevoCliente] = useState('');
  const [nota, setNota] = useState('');

  const cargar = () =>
    apiFetch(`/api/vehiculos/${vehiculo.id}/propietarios`).then(setPropietarios).catch((e) => aviso(e.message, 'error'));
  React.useEffect(() => { cargar(); }, [vehiculo.id]);

  const transferir = async (e) => {
    e.preventDefault();
    if (!nuevoCliente) return;
    try {
      await apiFetch(`/api/vehiculos/${vehiculo.id}/transferir`, {
        method: 'POST', body: JSON.stringify({ clienteId: Number(nuevoCliente), nota: nota || null }),
      });
      toast('Vehículo transferido');
      setNuevoCliente(''); setNota('');
      cargar(); recargar();
    } catch (err) { aviso(err.message, 'error'); }
  };

  const otrosClientes = clientes.filter((c) => c.id !== vehiculo.clienteId);

  return (
    <>
      <div className="modal-backdrop fade show" onClick={onClose}></div>
      <div className="modal fade show d-block" tabIndex={-1}>
        <div className="modal-dialog modal-dialog-centered modal-dialog-scrollable">
          <div className="modal-content">
            <div className="modal-header">
              <h6 className="modal-title">
                <i className="bi bi-arrow-left-right me-2"></i>{vehiculo.marca} {vehiculo.modelo}
                {vehiculo.patente && <span className="badge bg-dark ms-2">{vehiculo.patente}</span>}
              </h6>
              <button className="btn-close" onClick={onClose}></button>
            </div>
            <div className="modal-body">
              <div className="fw-bold small text-muted mb-2">Historial de propietarios</div>
              {!propietarios && <div className="text-center py-3"><div className="spinner-border spinner-border-sm text-primary" /></div>}
              {propietarios && (
                <div className="vstack gap-2 mb-3">
                  {propietarios.map((p) => (
                    <div key={p.id} className="d-flex justify-content-between align-items-center border-bottom pb-1 small">
                      <span className="fw-semibold">{p.cliente?.nombre || `Cliente #${p.clienteId}`}</span>
                      <span className="text-muted">
                        {fmtFechaHora(p.desde)} → {p.hasta ? fmtFechaHora(p.hasta) : <span className="badge bg-success-subtle text-success">actual</span>}
                      </span>
                    </div>
                  ))}
                  {propietarios.length === 0 && <div className="text-muted small">Sin registros (vehículo anterior al historial).</div>}
                </div>
              )}

              <div className="fw-bold small text-muted mb-2">Transferir a otro cliente</div>
              <form onSubmit={transferir} className="vstack gap-2">
                <select className="form-select form-select-sm" value={nuevoCliente} onChange={(e) => setNuevoCliente(e.target.value)} required>
                  <option value="">Nuevo propietario *</option>
                  {otrosClientes.map((c) => <option key={c.id} value={c.id}>{c.apellido}, {c.nombre}</option>)}
                </select>
                <input className="form-control form-control-sm" placeholder="Nota (ej: venta, sucesión)" value={nota} onChange={(e) => setNota(e.target.value)} />
                <button className="btn btn-sm btn-primary"><i className="bi bi-arrow-left-right me-1"></i>Transferir</button>
              </form>
            </div>
            <div className="modal-footer"><button className="btn btn-outline-secondary" onClick={onClose}>Cerrar</button></div>
          </div>
        </div>
      </div>
    </>
  );
}
