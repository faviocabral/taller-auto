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

// Estados de un turno agendado
export const ESTADO_AGENDA = {
  pendiente:  { label: 'Pendiente',    badge: 'bg-warning text-dark' },
  confirmado: { label: 'Confirmado',   badge: 'bg-primary' },
  completado: { label: 'Recepcionado', badge: 'bg-success' },
  cancelado:  { label: 'Cancelado',    badge: 'bg-danger' },
  ausente:    { label: 'Ausente',      badge: 'bg-secondary' },
};

// Estados de un trabajo asignado dentro de la orden
export const ESTADO_TRABAJO = {
  pendiente: { label: 'Pendiente', badge: 'bg-secondary' },
  en_curso:  { label: 'En curso',  badge: 'bg-warning text-dark' },
  pausado:   { label: 'Pausado',   badge: 'bg-info text-dark' },
  terminado: { label: 'Terminado', badge: 'bg-success' },
};

export const fmtGs = (n) => `Gs. ${Number(n || 0).toLocaleString('es-PY')}`;
export const fmtFecha = (f) => (f ? new Date(f).toLocaleDateString('es-PY') : '—');
export const fmtFechaHora = (f) => (f ? new Date(f).toLocaleString('es-PY', { dateStyle: 'short', timeStyle: 'short' }) : '—');
// minutos → "2 h 30 min" / "45 min"
export const fmtHoras = (min) => {
  if (!min) return '0 min';
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
};
