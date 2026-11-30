import { useSyncExternalStore } from 'react';
import { apiFetch } from './api';
import { aviso } from './utils/notify';

// Store global del panel: cache en memoria de las colecciones de la API.

let state = {
  clientes: [],
  vehiculos: [],
  mecanicos: [],
  ordenes: [],
  pagos: [],
  talleres: [],
  equipos: [],
  agendamientos: [],
};

let cargando = false;

const listeners = new Set();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useStore = (selector) =>
  useSyncExternalStore(subscribe, () => selector(state));

export const useCargando = () => useSyncExternalStore(subscribe, () => cargando);

export const cargarDatos = async () => {
  cargando = true;
  emit();
  try {
    const [clientes, vehiculos, mecanicos, ordenes, pagos, talleres, equipos, agendamientos] = await Promise.all([
      apiFetch('/api/clientes'),
      apiFetch('/api/vehiculos'),
      apiFetch('/api/mecanicos'),
      apiFetch('/api/ordenes'),
      apiFetch('/api/pagos'),
      apiFetch('/api/talleres'),
      apiFetch('/api/equipos'),
      apiFetch('/api/agendamientos'),
    ]);
    state = { clientes, vehiculos, mecanicos, ordenes, pagos, talleres, equipos, agendamientos };
  } finally {
    cargando = false;
    emit();
  }
};

const ejec = (fn) => fn().catch((e) => {
  aviso(e.message || 'Error de conexión con el servidor.', 'error');
  return undefined;
});

export const crearEn = (key, ruta) => (registro) =>
  ejec(async () => {
    const creado = await apiFetch(ruta, { method: 'POST', body: JSON.stringify(registro) });
    state = { ...state, [key]: [...state[key], creado] };
    emit();
    return creado;
  });

export const actualizarEn = (key, ruta) => (registro) =>
  ejec(async () => {
    const actualizado = await apiFetch(`${ruta}/${registro.id}`, { method: 'PUT', body: JSON.stringify(registro) });
    state = { ...state, [key]: state[key].map((i) => (i.id === actualizado.id ? actualizado : i)) };
    emit();
    return actualizado;
  });

export const eliminarEn = (key, ruta) => (id) =>
  ejec(async () => {
    await apiFetch(`${ruta}/${id}`, { method: 'DELETE' });
    state = { ...state, [key]: state[key].filter((i) => i.id !== id) };
    emit();
    return true;
  });

// Mover orden en el kanban (cambio de estado)
export const moverOrden = (ordenId, estado, nota) =>
  ejec(async () => {
    const actualizada = await apiFetch(`/api/ordenes/${ordenId}/estado`, {
      method: 'PUT', body: JSON.stringify({ estado, nota }),
    });
    state = { ...state, ordenes: state.ordenes.map((o) => (o.id === actualizada.id ? { ...o, ...actualizada } : o)) };
    emit();
    return actualizada;
  });

// Abono parcial/total sobre una factura pendiente
export const pagarFactura = (pagoId, monto, metodo) =>
  ejec(async () => {
    const actualizado = await apiFetch(`/api/pagos/${pagoId}/pagar`, {
      method: 'POST', body: JSON.stringify({ monto, metodo }),
    });
    state = { ...state, pagos: state.pagos.map((p) => (p.id === actualizado.id ? actualizado : p)) };
    emit();
    return actualizado;
  });

export const accionPago = (ruta) => (pagoId) =>
  ejec(async () => {
    const actualizado = await apiFetch(`/api/pagos/${pagoId}/${ruta}`, { method: 'POST' });
    state = { ...state, pagos: state.pagos.map((p) => (p.id === actualizado.id ? actualizado : p)) };
    emit();
    return actualizado;
  });

// Reemplazo puntual de un registro en el cache (cuando la API devuelve el objeto)
export const actualizarItem = (key, item) => {
  state = { ...state, [key]: state[key].map((i) => (i.id === item.id ? { ...i, ...item } : i)) };
  emit();
};
