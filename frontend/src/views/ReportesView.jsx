import './pivotSetup';
import 'jquery-ui-dist/jquery-ui.min.js';
import 'pivottable/dist/pivot.min.js';
import 'pivottable/dist/pivot.min.css';
import 'pivottable/dist/pivot.es.min.js';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ESTADO_ORDEN } from '../utils/estados';

const $ = window.jQuery;

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

const ESTADO_PAGO = { pendiente: 'Pendiente', en_revision: 'En revisión', confirmado: 'Pagado', rechazado: 'Rechazado' };

export const ReportesView = ({ clientes, vehiculos, mecanicos, ordenes, pagos }) => {
  const ref = useRef(null);
  const [dataset, setDataset] = useState('ordenes');

  const datasets = useMemo(() => {
    const clienteMap = Object.fromEntries(clientes.map((c) => [c.id, `${c.apellido}, ${c.nombre}`]));
    const mecanicoMap = Object.fromEntries(mecanicos.map((m) => [m.id, `${m.apellido}, ${m.nombre}`]));

    const f = (d) => (d ? new Date(d) : null);
    const partes = (d) => {
      const dt = f(d);
      return dt ? { Año: dt.getFullYear(), Mes: MESES[dt.getMonth()], 'Día semana': DIAS[dt.getDay()], Fecha: dt.toISOString().slice(0, 10) } : { Año: null, Mes: null, 'Día semana': null, Fecha: null };
    };

    return {
      ordenes: ordenes.map((o) => ({
        Orden: o.id,
        Estado: ESTADO_ORDEN[o.estado]?.label || o.estado,
        Prioridad: o.prioridad,
        Cliente: clienteMap[o.clienteId] || `#${o.clienteId}`,
        Vehículo: o.vehiculo?.nombre || `#${o.vehiculoId}`,
        Patente: o.vehiculo?.patente || '',
        Mecánico: mecanicoMap[o.mecanicoId] || 'Sin asignar',
        'Km ingreso': o.kmIngreso || 0,
        ...partes(o.fechaRecepcion),
      })),
      pagos: pagos.map((p) => ({
        Cliente: clienteMap[p.clienteId] || `#${p.clienteId}`,
        Orden: p.ordenId || '',
        Estado: ESTADO_PAGO[p.estado] || p.estado,
        Método: p.metodo || '',
        Monto: Number(p.monto || 0),
        Pagado: Number(p.montoPagado || 0),
        Saldo: Math.max(Number(p.monto || 0) - Number(p.montoPagado || 0), 0),
        ...partes(p.fechaPago),
      })),
      vehiculos: vehiculos.map((v) => ({
        Vehículo: `${v.marca} ${v.modelo}`,
        Marca: v.marca,
        Año: v.anio || null,
        Patente: v.patente || '',
        Cliente: clienteMap[v.clienteId] || `#${v.clienteId}`,
        Km: v.km || 0,
      })),
      clientes: clientes.map((c) => ({
        Cliente: `${c.apellido}, ${c.nombre}`,
        Documento: c.documento || '',
        Teléfono: c.telefono || '',
        Estado: c.activo ? 'Activo' : 'Inactivo',
        'Acceso portal': c.accesoUsuario ? 'Sí' : 'No',
      })),
    };
  }, [clientes, vehiculos, mecanicos, ordenes, pagos]);

  const config = {
    ordenes: { rows: ['Estado'], cols: ['Mecánico'], vals: [], rendererName: 'Tabla' },
    pagos: { rows: ['Mes'], cols: ['Estado'], vals: ['Pagado'], aggregatorName: 'Suma', rendererName: 'Tabla' },
    vehiculos: { rows: ['Marca'], cols: [], vals: [], rendererName: 'Tabla' },
    clientes: { rows: ['Cliente'], cols: [], vals: [], rendererName: 'Tabla' },
  };

  useEffect(() => {
    if (!ref.current) return;
    const renderers = $.extend({}, $.pivotUtilities.renderers, $.pivotUtilities.gchart_renderers || {});
    $(ref.current).pivotUI(datasets[dataset], {
      renderers,
      localeStrings: $.pivotUtilities.locales?.es?.localeStrings,
      aggregators: $.pivotUtilities.locales?.es?.aggregators || $.pivotUtilities.aggregators,
      ...config[dataset],
    }, true, 'es');
    return () => { $(ref.current).empty(); };
  }, [dataset, datasets]);

  return (
    <div>
      <div className="btn-group mb-3">
        {[['ordenes', 'Órdenes'], ['pagos', 'Facturación'], ['vehiculos', 'Vehículos'], ['clientes', 'Clientes']].map(([k, l]) => (
          <button key={k} className={`btn btn-sm ${dataset === k ? 'btn-primary' : 'btn-outline-primary'}`} onClick={() => setDataset(k)}>
            {l} <span className="badge bg-light text-dark ms-1">{datasets[k].length}</span>
          </button>
        ))}
      </div>
      <div className="card shadow-sm">
        <div className="card-body" ref={ref}></div>
      </div>
    </div>
  );
};

export default ReportesView;
