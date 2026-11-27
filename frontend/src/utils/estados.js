// Estados de la orden de trabajo (ciclo del taller)
export const ESTADO_ORDEN = {
  recepcion:   { label: 'Recepción',    badge: 'bg-secondary', col: 'border-secondary' },
  presupuesto: { label: 'Presupuesto',  badge: 'bg-info text-dark', col: 'border-info' },
  aprobado:    { label: 'Aprobado',     badge: 'bg-primary',   col: 'border-primary' },
  en_trabajo:  { label: 'En trabajo',   badge: 'bg-warning text-dark', col: 'border-warning' },
  pausado:     { label: 'Pausado',      badge: 'bg-secondary', col: 'border-secondary' },
  terminado:   { label: 'Terminado',    badge: 'bg-success',   col: 'border-success' },
  entregado:   { label: 'Entregado',    badge: 'bg-dark',      col: 'border-dark' },
  cancelado:   { label: 'Cancelado',    badge: 'bg-danger',    col: 'border-danger' },
};

export const COLUMNAS_KANBAN = ['recepcion', 'presupuesto', 'aprobado', 'en_trabajo', 'pausado', 'terminado', 'entregado'];

export const PRIORIDAD = {
  baja: { label: 'Baja', badge: 'bg-secondary-subtle text-secondary' },
  normal: { label: 'Normal', badge: 'bg-primary-subtle text-primary' },
  alta: { label: 'Alta', badge: 'bg-warning-subtle text-warning-emphasis' },
  urgente: { label: 'Urgente', badge: 'bg-danger-subtle text-danger' },
};

export const TIPO_EVIDENCIA = {
  recepcion: 'Cómo vino',
  trabajo: 'Trabajo',
  entrega: 'Entrega',
};

export const fmtGs = (n) => `Gs. ${Number(n || 0).toLocaleString('es-PY')}`;
export const fmtFecha = (f) => (f ? new Date(f).toLocaleDateString('es-PY') : '—');
export const fmtFechaHora = (f) => (f ? new Date(f).toLocaleString('es-PY', { dateStyle: 'short', timeStyle: 'short' }) : '—');
