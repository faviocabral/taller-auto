// Cliente HTTP hacia el backend. El token JWT se guarda en localStorage.
// VITE_API_URL solo hace falta en desarrollo (ej: http://localhost:3800);
// en producción el backend sirve el frontend en el mismo origen y queda vacío.

import { bloquearPantalla, desbloquearPantalla } from './utils/notify';

const API_URL = import.meta.env.VITE_API_URL || '';

// Anti doble-submit: si hay una mutación idéntica (método+path+body) en curso
// se devuelve la misma promesa en lugar de lanzar un segundo request.
const mutacionesEnCurso = new Map();

// Bloqueo de pantalla: el loader solo aparece si la transacción tarda más de
// ~250ms (en requests rápidos ni se nota; el dedupe de arriba cubre el
// doble-click dentro de esa ventana).
let mutacionesPendientes = 0;
let loaderTimer = null;
let loaderVisible = false;

const iniciarMutacion = () => {
  mutacionesPendientes++;
  if (!loaderVisible && !loaderTimer) {
    loaderTimer = setTimeout(() => {
      loaderTimer = null;
      loaderVisible = true;
      bloquearPantalla();
    }, 250);
  }
};

const finMutacion = () => {
  if (--mutacionesPendientes > 0) return;
  if (loaderTimer) { clearTimeout(loaderTimer); loaderTimer = null; }
  if (loaderVisible) { loaderVisible = false; desbloquearPantalla(); }
};

export const getToken = () => localStorage.getItem('token');
export const setToken = (t) => (t ? localStorage.setItem('token', t) : localStorage.removeItem('token'));

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// Cuando la API responde 401 (token vencido/inválido) se llama a este
// handler: App lo usa para cerrar sesión y volver al login.
let onSesionExpirada = null;
export const setOnSesionExpirada = (cb) => { onSesionExpirada = cb; };

export const apiFetch = async (path, options = {}) => {
  const method = (options.method || 'GET').toUpperCase();
  const esMutacion = method !== 'GET';
  // FormData no se puede serializar para deduplicar; el loader lo cubre igual
  const claveDedupe = esMutacion && !(options.body instanceof FormData)
    ? `${method} ${path} ${typeof options.body === 'string' ? options.body : ''}`
    : null;

  if (claveDedupe && mutacionesEnCurso.has(claveDedupe)) {
    return mutacionesEnCurso.get(claveDedupe);
  }

  const ejecutar = (async () => {
    if (esMutacion) iniciarMutacion();
    try {
      const token = getToken();
      const isFormData = options.body instanceof FormData;

      const res = await fetch(`${API_URL}${path}`, {
        ...options,
        headers: {
          ...(options.body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(options.headers || {}),
        },
      });

      const data = res.status !== 204 ? await res.json().catch(() => null) : null;
      if (!res.ok) {
        // 401 = token ausente/vencido; también cubre el viejo 403 "Sesión expirada"
        // del backend anterior (los 403 de permisos NO cierran sesión).
        const sesionMuerta =
          res.status === 401 ||
          (res.status === 403 && /expirada|inv.lido/i.test(data?.error || ''));
        if (sesionMuerta && !path.startsWith('/api/login')) {
          setToken(null);
          onSesionExpirada?.();
        }
        throw new ApiError(data?.error || `Error ${res.status}`, res.status);
      }
      return data;
    } finally {
      if (claveDedupe) mutacionesEnCurso.delete(claveDedupe);
      if (esMutacion) finMutacion();
    }
  })();

  if (claveDedupe) mutacionesEnCurso.set(claveDedupe, ejecutar);
  return ejecutar;
};

// Upload con FormData (evidencias, comprobantes, documentos)
export const apiFetchForm = (path, formData, method = 'POST') =>
  apiFetch(path, { method, body: formData });
