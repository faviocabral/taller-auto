// Cliente HTTP hacia el backend. El token JWT se guarda en localStorage.
// VITE_API_URL solo hace falta en desarrollo (ej: http://localhost:3800);
// en producción el backend sirve el frontend en el mismo origen y queda vacío.

const API_URL = import.meta.env.VITE_API_URL || '';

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
};

// Upload con FormData (evidencias, comprobantes, documentos)
export const apiFetchForm = (path, formData, method = 'POST') =>
  apiFetch(path, { method, body: formData });
