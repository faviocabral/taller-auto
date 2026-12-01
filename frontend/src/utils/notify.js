import Swal from 'sweetalert2';

// Dedupe de mensajes: un doble-submit dispara dos handlers que esperan la
// misma mutación y muestran el mismo toast — si el mensaje se repite dentro
// de ~1s solo se muestra una vez.
let ultimo = { mensaje: null, ts: 0 };
const esRepetido = (mensaje) => {
  const ahora = Date.now();
  const repetido = mensaje === ultimo.mensaje && ahora - ultimo.ts < 1200;
  ultimo = { mensaje, ts: ahora };
  return repetido;
};

// Toast rápido (éxito/info) — esquina superior, desaparece solo
export const toast = (mensaje, icon = 'success') =>
  !esRepetido(mensaje) &&
  Swal.fire({
    toast: true,
    position: 'top-end',
    icon,
    title: mensaje,
    showConfirmButton: false,
    timer: 2500,
    timerProgressBar: true,
  });

// Aviso de validación o información — toast con más tiempo de lectura
export const aviso = (mensaje, icon = 'warning') =>
  !esRepetido(mensaje) &&
  Swal.fire({
    toast: true,
    position: 'top-end',
    icon,
    title: mensaje,
    showConfirmButton: false,
    timer: 4500,
    timerProgressBar: true,
  });

// Loader bloqueante — la pantalla queda bloqueada hasta desbloquearPantalla()
export const bloquearPantalla = (titulo = 'Procesando...') =>
  Swal.fire({
    title: titulo,
    allowOutsideClick: false,
    allowEscapeKey: false,
    showConfirmButton: false,
    didOpen: () => Swal.showLoading(),
  });

export const desbloquearPantalla = () => Swal.close();

// Confirmación (reemplaza confirm()) — devuelve Promise<boolean>
export const confirmar = async (titulo, texto = 'Esta acción no se puede deshacer.') => {
  const res = await Swal.fire({
    icon: 'question',
    title: titulo,
    text: texto,
    showCancelButton: true,
    confirmButtonText: 'Sí, confirmar',
    cancelButtonText: 'Cancelar',
    confirmButtonColor: '#dc3545',
    cancelButtonColor: '#6c757d',
  });
  return res.isConfirmed;
};
