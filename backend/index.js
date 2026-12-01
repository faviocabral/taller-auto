import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import knexConfig from 'knex';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { GoogleGenAI } from '@google/genai';

const db = knexConfig({
  client: 'pg',
  connection: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432'),
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME || 'postgres',
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
  },
});

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
app.use(cors());
app.use(express.json({ limit: '2mb' }));

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-cambiar';
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });

// ---------- Cloudflare R2 (S3-compatible) ----------
const R2_BUCKET = process.env.R2_BUCKET;
const s3 = process.env.R2_ACCOUNT_ID && R2_BUCKET ? new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
  },
}) : null;

async function r2Subir(ruta, buffer, contentType) {
  if (!s3) throw new Error('R2 no configurado');
  await s3.send(new PutObjectCommand({ Bucket: R2_BUCKET, Key: ruta, Body: buffer, ContentType: contentType }));
}

async function r2UrlFirmada(ruta, segundos = 3600) {
  if (!s3) return null;
  return getSignedUrl(s3, new GetObjectCommand({ Bucket: R2_BUCKET, Key: ruta }), { expiresIn: segundos });
}

async function r2Borrar(ruta) {
  if (!s3 || !ruta) return;
  try { await s3.send(new DeleteObjectCommand({ Bucket: R2_BUCKET, Key: ruta })); } catch { /* no crítico */ }
}

// ---------- Gemini ----------
const genai = process.env.GEMINI_API_KEY ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }) : null;
const MODELO = 'gemini-2.5-flash';

async function leerComprobante(buffer, mimeType) {
  if (!genai) return null;
  try {
    const res = await genai.models.generateContent({
      model: MODELO,
      contents: [{
        role: 'user',
        parts: [
          { inlineData: { data: buffer.toString('base64'), mimeType } },
          { text: `Es un comprobante de transferencia bancaria (Paraguay). Extraé y respondé SOLO JSON sin markdown:
{"monto":numero_en_guaranies_sin_puntos,"nro_comprobante":"string o null","banco":"string o null","remitente":"string o null","fecha":"YYYY-MM-DD o null"}` },
        ],
      }],
    });
    const txt = res.text.trim().replace(/^```json?\s*|```\s*$/g, '');
    return JSON.parse(txt);
  } catch (e) { console.error('Gemini OCR:', e.message); return null; }
}

async function leerDocVehiculo(buffer, mimeType) {
  if (!genai) return null;
  try {
    const res = await genai.models.generateContent({
      model: MODELO,
      contents: [{
        role: 'user',
        parts: [
          { inlineData: { data: buffer.toString('base64'), mimeType } },
          { text: `Es un documento de vehículo (habilitación, cédula verde o similar). Extraé y respondé SOLO JSON sin markdown:
{"marca":"string o null","modelo":"string o null","anio":numero_o_null,"patente":"string o null","chasis":"string o null","color":"string o null"}` },
        ],
      }],
    });
    const txt = res.text.trim().replace(/^```json?\s*|```\s*$/g, '');
    return JSON.parse(txt);
  } catch (e) { console.error('Gemini doc:', e.message); return null; }
}

// ---------- Auth ----------
function sign(u) {
  return jwt.sign(
    { id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol || 'staff', clienteId: u.cliente_id || null, mecanicoId: u.mecanico_id || null },
    JWT_SECRET, { expiresIn: '12h' },
  );
}

function verificarToken(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Sesión expirada. Ingresá nuevamente.' });
  try { req.usuario = jwt.verify(token, JWT_SECRET); next(); }
  catch { return res.status(401).json({ error: 'Sesión expirada. Ingresá nuevamente.' }); }
}

const soloStaff = (req, res, next) =>
  req.usuario.rol === 'staff' ? next() : res.status(403).json({ error: 'Sin permisos' });
const soloMecanico = (req, res, next) =>
  req.usuario.rol === 'mecanico' ? next() : res.status(403).json({ error: 'Sin permisos' });
const soloCliente = (req, res, next) =>
  req.usuario.rol === 'cliente' ? next() : res.status(403).json({ error: 'Sin permisos' });

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.post('/api/login', async (req, res) => {
  const { usuario, password } = req.body || {};
  if (!usuario || !password) return res.status(400).json({ error: 'Usuario y contraseña requeridos' });
  const u = await db('usuarios').where({ usuario: usuario.trim() }).first();
  if (!u || !(await bcrypt.compare(password, u.password_hash)))
    return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
  res.json({ token: sign(u), usuario: u.usuario, nombre: u.nombre, rol: u.rol || 'staff' });
});

// ---------- Mappers ----------
const num = (v) => (v == null ? null : Number(v));

const clienteOut = (c) => c && ({
  id: c.id, nombre: c.nombre, apellido: c.apellido, documento: c.documento,
  telefono: c.telefono, email: c.email, direccion: c.direccion,
  activo: c.activo, creadoEn: c.creado_en,
});

const vehiculoOut = (v) => v && ({
  id: v.id, clienteId: num(v.cliente_id), marca: v.marca, modelo: v.modelo,
  anio: v.anio, patente: v.patente, color: v.color, chasis: v.chasis,
  km: v.km, fotoUrl: v.foto_url, creadoEn: v.creado_en,
});

const mecanicoOut = (m) => m && ({
  id: m.id, nombre: m.nombre, apellido: m.apellido, telefono: m.telefono,
  especialidad: m.especialidad, activo: m.activo, tallerId: num(m.taller_id),
  valorHora: num(m.valor_hora),
  taller: m.taller_nombre ? { nombre: m.taller_nombre } : null,
});

const ordenOut = (o) => o && ({
  id: o.id, vehiculoId: num(o.vehiculo_id), clienteId: num(o.cliente_id),
  mecanicoId: num(o.mecanico_id), tallerId: num(o.taller_id),
  agendamientoId: num(o.agendamiento_id),
  estado: o.estado, motivo: o.motivo,
  kmIngreso: o.km_ingreso, prioridad: o.prioridad, observaciones: o.observaciones,
  fechaRecepcion: o.fecha_recepcion, fechaEntrega: o.fecha_entrega, creadoEn: o.creado_en,
  // joins opcionales
  vehiculo: o.vehiculo, cliente: o.cliente, mecanico: o.mecanico, taller: o.taller,
});

const itemOut = (i) => i && ({
  id: i.id, presupuestoId: num(i.presupuesto_id), descripcion: i.descripcion,
  tipo: i.tipo, cantidad: num(i.cantidad), precioUnit: num(i.precio_unit),
  trabajoId: num(i.trabajo_id), mecanicoId: num(i.mecanico_id),
});

// pago = factura generada desde este presupuesto (si existe)
const presupuestoOut = (p, items, pago) => p && ({
  id: p.id, ordenId: num(p.orden_id), estado: p.estado, nota: p.nota,
  creadoEn: p.creado_en, respondidoEn: p.respondido_en,
  items: (items || []).map(itemOut),
  total: (items || []).reduce((a, i) => a + num(i.cantidad) * num(i.precio_unit), 0),
  pagoId: pago ? num(pago.id) : null,
  pagoEstado: pago ? pago.estado : null,
});

const evidenciaOut = (e, url) => e && ({
  id: e.id, ordenId: num(e.orden_id), trabajoId: num(e.trabajo_id),
  tipo: e.tipo, descripcion: e.descripcion,
  subidoPor: e.subido_por, creadoEn: e.creado_en, url,
});

const pagoOut = (p) => p && ({
  id: p.id, clienteId: num(p.cliente_id), ordenId: num(p.orden_id),
  presupuestoId: num(p.presupuesto_id),
  monto: num(p.monto), montoPagado: num(p.monto_pagado), montoDeclarado: num(p.monto_declarado),
  metodo: p.metodo, fechaPago: p.fecha_pago, vencimiento: p.vencimiento,
  estado: p.estado, registradoPor: p.registrado_por,
  comprobanteUrl: p.comprobante_url ? true : false,
  nroComprobante: p.nro_comprobante, banco: p.banco, remitente: p.remitente,
  detalle: p.detalle, creadoEn: p.creado_en,
});

const seguimientoOut = (s) => s && ({
  id: s.id, ordenId: num(s.orden_id), estado: s.estado, nota: s.nota,
  creadoPor: s.creado_por, creadoEn: s.creado_en,
});

const tallerOut = (t) => t && ({
  id: t.id, nombre: t.nombre, direccion: t.direccion, telefono: t.telefono,
  activo: t.activo, creadoEn: t.creado_en,
});

const equipoOut = (e, miembros) => e && ({
  id: e.id, tallerId: num(e.taller_id), nombre: e.nombre,
  jefeId: num(e.jefe_id), activo: e.activo, creadoEn: e.creado_en,
  jefe: e.jefe_nombre ? { nombre: e.jefe_nombre } : null,
  taller: e.taller_nombre ? { nombre: e.taller_nombre } : null,
  miembros: miembros || [],
});

const agendamientoOut = (a) => a && ({
  id: a.id, clienteId: num(a.cliente_id), vehiculoId: num(a.vehiculo_id),
  tallerId: num(a.taller_id), fechaHora: a.fecha_hora, motivo: a.motivo,
  estado: a.estado, nota: a.nota, ordenId: num(a.orden_id),
  creadoPor: a.creado_por, creadoEn: a.creado_en,
  // joins opcionales
  cliente: a.cliente, vehiculo: a.vehiculo, taller: a.taller,
});

const propietarioOut = (p) => p && ({
  id: p.id, vehiculoId: num(p.vehiculo_id), clienteId: num(p.cliente_id),
  desde: p.desde, hasta: p.hasta, nota: p.nota,
  cliente: p.cliente_nombre ? { nombre: p.cliente_nombre } : null,
});

const trabajoOut = (t, horas) => t && ({
  id: t.id, ordenId: num(t.orden_id), mecanicoId: num(t.mecanico_id),
  equipoId: num(t.equipo_id), descripcion: t.descripcion, estado: t.estado,
  orden: t.orden, iniciadoEn: t.iniciado_en, terminadoEn: t.terminado_en,
  creadoEn: t.creado_en, valorHora: num(t.valor_hora), horasLts: num(t.horas_lts),
  minutosEfectivos: horas ? horas.minutos : null,
  horasPorMecanico: horas ? horas.porMecanico : null,
  mecanico: t.mecanico_nombre ? { nombre: t.mecanico_nombre } : null,
  equipo: t.equipo_nombre ? { nombre: t.equipo_nombre } : null,
});

const eventoOut = (e) => e && ({
  id: e.id, trabajoId: num(e.trabajo_id), mecanicoId: num(e.mecanico_id),
  evento: e.evento, nota: e.nota, creadoEn: e.creado_en,
  mecanico: e.mecanico_nombre ? { nombre: e.mecanico_nombre } : null,
});

const ESTADOS_ORDEN = ['recepcion', 'presupuesto', 'aprobado', 'en_trabajo', 'pausado', 'terminado', 'entregado', 'cancelado'];
const ACTIVAS = ['recepcion', 'presupuesto', 'aprobado', 'en_trabajo', 'pausado', 'terminado'];
const ESTADOS_AGENDA = ['pendiente', 'confirmado', 'cancelado', 'completado', 'ausente'];

// Máquina de estados de un trabajo: evento → estados válidos de origen / estado destino
const EVENTOS_TRABAJO = {
  inicio: { desde: ['pendiente'], a: 'en_curso', texto: 'iniciado' },
  pausa: { desde: ['en_curso'], a: 'pausado', texto: 'pausado' },
  reanudar: { desde: ['pausado'], a: 'en_curso', texto: 'reanudado' },
  fin: { desde: ['en_curso', 'pausado'], a: 'terminado', texto: 'terminado' },
};

// Tramos efectivos de un trabajo: inicio/reanudar → pausa/fin, por mecánico.
// Un tramo abierto (en_curso) cuenta hasta ahora.
function calcularTramos(eventos) {
  const tramos = [];
  let abierto = null;
  for (const ev of [...eventos].sort((a, b) => a.id - b.id)) {
    if ((ev.evento === 'inicio' || ev.evento === 'reanudar') && !abierto) {
      abierto = { mecanicoId: ev.mecanico_id, mecanico: ev.mecanico_nombre, desde: new Date(ev.creado_en) };
    } else if ((ev.evento === 'pausa' || ev.evento === 'fin') && abierto) {
      tramos.push({ ...abierto, hasta: new Date(ev.creado_en) });
      abierto = null;
    }
  }
  if (abierto) tramos.push({ ...abierto, hasta: new Date() });
  return tramos;
}

// { minutos, porMecanico: [{mecanicoId, nombre, minutos}] }
function resumirHoras(eventos) {
  const tramos = calcularTramos(eventos);
  const porMecanico = new Map();
  for (const t of tramos) {
    const mins = Math.max(0, (t.hasta - t.desde) / 60000);
    const key = t.mecanicoId ?? 0;
    const actual = porMecanico.get(key) || { mecanicoId: t.mecanicoId ?? null, nombre: t.mecanico || null, minutos: 0 };
    actual.minutos += mins;
    if (t.mecanico) actual.nombre = t.mecanico;
    porMecanico.set(key, actual);
  }
  return {
    minutos: Math.round(tramos.reduce((a, t) => a + (t.hasta - t.desde) / 60000, 0)),
    porMecanico: [...porMecanico.values()].map((p) => ({ ...p, minutos: Math.round(p.minutos) })),
  };
}

async function registrarSeguimiento(ordenId, estado, nota, creadoPor = 'staff') {
  await db('orden_seguimiento').insert({ orden_id: ordenId, estado, nota: nota || null, creado_por: creadoPor });
}

async function ordenesConJoin(query) {
  const rows = await query
    .leftJoin('vehiculos', 'ordenes.vehiculo_id', 'vehiculos.id')
    .leftJoin('clientes', 'ordenes.cliente_id', 'clientes.id')
    .leftJoin('mecanicos', 'ordenes.mecanico_id', 'mecanicos.id')
    .leftJoin('talleres', 'ordenes.taller_id', 'talleres.id')
    .select('ordenes.*',
      db.raw("vehiculos.marca || ' ' || vehiculos.modelo as vehiculo_nombre"),
      'vehiculos.patente as vehiculo_patente',
      db.raw("clientes.nombre || ' ' || clientes.apellido as cliente_nombre"),
      db.raw("coalesce(mecanicos.nombre || ' ' || mecanicos.apellido, null) as mecanico_nombre"),
      'talleres.nombre as taller_nombre');
  return rows.map((o) => ordenOut({
    ...o,
    vehiculo: o.vehiculo_nombre ? { nombre: o.vehiculo_nombre, patente: o.vehiculo_patente } : null,
    cliente: o.cliente_nombre ? { nombre: o.cliente_nombre } : null,
    mecanico: o.mecanico_nombre ? { nombre: o.mecanico_nombre } : null,
    taller: o.taller_nombre ? { nombre: o.taller_nombre } : null,
  }));
}

async function agendamientosConJoin(query) {
  const rows = await query
    .leftJoin('clientes', 'agendamientos.cliente_id', 'clientes.id')
    .leftJoin('vehiculos', 'agendamientos.vehiculo_id', 'vehiculos.id')
    .leftJoin('talleres', 'agendamientos.taller_id', 'talleres.id')
    .select('agendamientos.*',
      db.raw("clientes.nombre || ' ' || clientes.apellido as cliente_nombre"),
      db.raw("vehiculos.marca || ' ' || vehiculos.modelo as vehiculo_nombre"),
      'vehiculos.patente as vehiculo_patente',
      'talleres.nombre as taller_nombre');
  return rows.map((a) => agendamientoOut({
    ...a,
    cliente: a.cliente_nombre ? { nombre: a.cliente_nombre } : null,
    vehiculo: a.vehiculo_nombre ? { nombre: a.vehiculo_nombre, patente: a.vehiculo_patente } : null,
    taller: a.taller_nombre ? { nombre: a.taller_nombre } : null,
  }));
}

// Cierra el propietario vigente, registra el nuevo y actualiza el vehículo (atómico)
async function transferirPropiedad(vehiculo, clienteId, nota = null) {
  return db.transaction(async (trx) => {
    await trx('vehiculo_propietarios')
      .where({ vehiculo_id: vehiculo.id }).whereNull('hasta')
      .update({ hasta: new Date() });
    await trx('vehiculo_propietarios').insert({
      vehiculo_id: vehiculo.id, cliente_id: clienteId, nota });
    const [v] = await trx('vehiculos').where({ id: vehiculo.id })
      .update({ cliente_id: clienteId }).returning('*');
    return v;
  });
}

// ¿El mecánico puede tocar la orden? (mecánico directo o con trabajo/equipo asignado)
async function mecanicoAsignado(orden, mecanicoId) {
  if (!mecanicoId) return false;
  if (Number(orden.mecanico_id) === Number(mecanicoId)) return true;
  const t = await db('orden_trabajos')
    .where('orden_trabajos.orden_id', orden.id)
    .where(function () {
      this.where('orden_trabajos.mecanico_id', mecanicoId)
        .orWhereIn('orden_trabajos.equipo_id',
          db('equipo_miembros').where({ mecanico_id: mecanicoId }).select('equipo_id'));
    })
    .first('orden_trabajos.id');
  return !!t;
}

// ¿El mecánico es dueño del trabajo? (asignado a él o a un equipo donde es miembro)
async function mecanicoAsignadoATrabajo(trabajo, mecanicoId) {
  if (!mecanicoId) return false;
  if (Number(trabajo.mecanico_id) === Number(mecanicoId)) return true;
  if (!trabajo.equipo_id) return false;
  const m = await db('equipo_miembros')
    .where({ equipo_id: trabajo.equipo_id, mecanico_id: mecanicoId }).first();
  return !!m;
}

async function miembrosDe(equipoId) {
  const rows = await db('equipo_miembros')
    .join('mecanicos', 'equipo_miembros.mecanico_id', 'mecanicos.id')
    .where('equipo_miembros.equipo_id', equipoId)
    .select('mecanicos.id', 'mecanicos.nombre', 'mecanicos.apellido');
  return rows.map((m) => ({ id: m.id, nombre: `${m.nombre} ${m.apellido}` }));
}

async function setMiembros(equipoId, lista) {
  await db('equipo_miembros').where({ equipo_id: equipoId }).del();
  const ids = [...new Set((lista || []).map(Number).filter(Boolean))];
  if (ids.length) {
    await db('equipo_miembros').insert(ids.map((mecanico_id) => ({ equipo_id: equipoId, mecanico_id })));
  }
}

// ---------- Clientes ----------
app.get('/api/clientes', verificarToken, soloStaff, async (_req, res) => {
  const rows = await db('clientes').orderBy('apellido').orderBy('nombre');
  // acceso portal
  const accesos = await db('usuarios').whereNotNull('cliente_id').select('cliente_id', 'usuario');
  const mapa = new Map(accesos.map((a) => [Number(a.cliente_id), a.usuario]));
  res.json(rows.map((c) => ({ ...clienteOut(c), accesoUsuario: mapa.get(Number(c.id)) || null })));
});

app.post('/api/clientes', verificarToken, soloStaff, async (req, res) => {
  const { nombre, apellido, documento, telefono, email, direccion } = req.body || {};
  if (!nombre?.trim() || !apellido?.trim()) return res.status(400).json({ error: 'Nombre y apellido requeridos' });
  const [row] = await db('clientes').insert({
    nombre: nombre.trim(), apellido: apellido.trim(),
    documento: documento?.trim() || null, telefono: telefono?.trim() || null,
    email: email?.trim() || null, direccion: direccion?.trim() || null,
  }).returning('*');
  res.status(201).json(clienteOut(row));
});

app.put('/api/clientes/:id', verificarToken, soloStaff, async (req, res) => {
  const { nombre, apellido, documento, telefono, email, direccion, activo } = req.body || {};
  const data = {};
  if (nombre !== undefined) data.nombre = nombre.trim();
  if (apellido !== undefined) data.apellido = apellido.trim();
  if (documento !== undefined) data.documento = documento?.trim() || null;
  if (telefono !== undefined) data.telefono = telefono?.trim() || null;
  if (email !== undefined) data.email = email?.trim() || null;
  if (direccion !== undefined) data.direccion = direccion?.trim() || null;
  if (activo !== undefined) data.activo = !!activo;
  const [row] = await db('clientes').where({ id: req.params.id }).update(data).returning('*');
  if (!row) return res.status(404).json({ error: 'Cliente no encontrado' });
  res.json(clienteOut(row));
});

app.delete('/api/clientes/:id', verificarToken, soloStaff, async (req, res) => {
  const n = await db('clientes').where({ id: req.params.id }).del();
  if (!n) return res.status(404).json({ error: 'Cliente no encontrado' });
  res.json({ ok: true });
});

// Acceso al portal del cliente (crea/actualiza usuario)
app.post('/api/clientes/:id/acceso', verificarToken, soloStaff, async (req, res) => {
  const { usuario, password } = req.body || {};
  const cliente = await db('clientes').where({ id: req.params.id }).first();
  if (!cliente) return res.status(404).json({ error: 'Cliente no encontrado' });
  const existente = await db('usuarios').where({ cliente_id: cliente.id }).first();
  if (existente) {
    const data = {};
    if (usuario?.trim()) data.usuario = usuario.trim();
    if (password) data.password_hash = await bcrypt.hash(password, 10);
    if (Object.keys(data).length) await db('usuarios').where({ id: existente.id }).update(data);
    return res.json({ ok: true, usuario: data.usuario || existente.usuario });
  }
  if (!usuario?.trim() || !password) return res.status(400).json({ error: 'Usuario y contraseña requeridos' });
  const choque = await db('usuarios').where({ usuario: usuario.trim() }).first();
  if (choque) return res.status(409).json({ error: 'Ese usuario ya existe' });
  await db('usuarios').insert({
    usuario: usuario.trim(), password_hash: await bcrypt.hash(password, 10),
    nombre: `${cliente.nombre} ${cliente.apellido}`, rol: 'cliente', cliente_id: cliente.id,
  });
  res.status(201).json({ ok: true, usuario: usuario.trim() });
});

app.delete('/api/clientes/:id/acceso', verificarToken, soloStaff, async (req, res) => {
  await db('usuarios').where({ cliente_id: req.params.id }).del();
  res.json({ ok: true });
});

// ---------- Vehículos ----------
app.get('/api/vehiculos', verificarToken, soloStaff, async (req, res) => {
  let q = db('vehiculos')
    .leftJoin('clientes', 'vehiculos.cliente_id', 'clientes.id')
    .select('vehiculos.*', db.raw("clientes.nombre || ' ' || clientes.apellido as cliente_nombre"))
    .orderBy('vehiculos.id');
  if (req.query.clienteId) q = q.where('vehiculos.cliente_id', req.query.clienteId);
  const rows = await q;
  res.json(rows.map((v) => ({ ...vehiculoOut(v), clienteNombre: v.cliente_nombre })));
});

app.post('/api/vehiculos', verificarToken, soloStaff, async (req, res) => {
  const { clienteId, marca, modelo, anio, patente, color, chasis, km } = req.body || {};
  if (!clienteId || !marca?.trim() || !modelo?.trim())
    return res.status(400).json({ error: 'Cliente, marca y modelo requeridos' });
  const [row] = await db('vehiculos').insert({
    cliente_id: clienteId, marca: marca.trim(), modelo: modelo.trim(),
    anio: anio || null, patente: patente?.trim() || null, color: color?.trim() || null,
    chasis: chasis?.trim() || null, km: km || null,
  }).returning('*');
  await db('vehiculo_propietarios').insert({ vehiculo_id: row.id, cliente_id: row.cliente_id });
  res.status(201).json(vehiculoOut(row));
});

app.put('/api/vehiculos/:id', verificarToken, soloStaff, async (req, res) => {
  const { clienteId, marca, modelo, anio, patente, color, chasis, km } = req.body || {};
  const actual = await db('vehiculos').where({ id: req.params.id }).first();
  if (!actual) return res.status(404).json({ error: 'Vehículo no encontrado' });
  const data = {};
  if (marca !== undefined) data.marca = marca.trim();
  if (modelo !== undefined) data.modelo = modelo.trim();
  if (anio !== undefined) data.anio = anio || null;
  if (patente !== undefined) data.patente = patente?.trim() || null;
  if (color !== undefined) data.color = color?.trim() || null;
  if (chasis !== undefined) data.chasis = chasis?.trim() || null;
  if (km !== undefined) data.km = km || null;
  if (Object.keys(data).length)
    await db('vehiculos').where({ id: actual.id }).update(data);
  // Cambio de dueño → queda en el historial de propietarios
  if (clienteId !== undefined && Number(clienteId) !== Number(actual.cliente_id)) {
    const cliente = await db('clientes').where({ id: clienteId }).first();
    if (!cliente) return res.status(404).json({ error: 'Cliente no encontrado' });
    const v = await transferirPropiedad(actual, clienteId);
    return res.json(vehiculoOut(v));
  }
  const row = await db('vehiculos').where({ id: actual.id }).first();
  res.json(vehiculoOut(row));
});

app.delete('/api/vehiculos/:id', verificarToken, soloStaff, async (req, res) => {
  const n = await db('vehiculos').where({ id: req.params.id }).del();
  if (!n) return res.status(404).json({ error: 'Vehículo no encontrado' });
  res.json({ ok: true });
});

// Transferencia explícita de propiedad (con nota) + historial
app.post('/api/vehiculos/:id/transferir', verificarToken, soloStaff, async (req, res) => {
  const { clienteId, nota } = req.body || {};
  const vehiculo = await db('vehiculos').where({ id: req.params.id }).first();
  if (!vehiculo) return res.status(404).json({ error: 'Vehículo no encontrado' });
  const cliente = await db('clientes').where({ id: clienteId }).first();
  if (!cliente) return res.status(404).json({ error: 'Cliente no encontrado' });
  if (Number(vehiculo.cliente_id) === Number(clienteId))
    return res.status(409).json({ error: 'El vehículo ya pertenece a ese cliente' });
  const row = await transferirPropiedad(vehiculo, clienteId, nota?.trim() || null);
  res.json(vehiculoOut(row));
});

app.get('/api/vehiculos/:id/propietarios', verificarToken, soloStaff, async (req, res) => {
  const rows = await db('vehiculo_propietarios')
    .leftJoin('clientes', 'vehiculo_propietarios.cliente_id', 'clientes.id')
    .where('vehiculo_propietarios.vehiculo_id', req.params.id)
    .select('vehiculo_propietarios.*',
      db.raw("clientes.nombre || ' ' || clientes.apellido as cliente_nombre"))
    .orderBy('vehiculo_propietarios.id', 'desc');
  res.json(rows.map(propietarioOut));
});

// OCR de documento del vehículo (habilitación/cédula) — devuelve campos sugeridos
app.post('/api/vehiculos/leer-doc', verificarToken, soloStaff, upload.single('archivo'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Archivo requerido' });
  const datos = await leerDocVehiculo(req.file.buffer, req.file.mimetype);
  if (!datos) return res.status(502).json({ error: 'No se pudo leer el documento' });
  res.json(datos);
});

// ---------- Mecánicos ----------
app.get('/api/mecanicos', verificarToken, soloStaff, async (_req, res) => {
  const rows = await db('mecanicos')
    .leftJoin('talleres', 'mecanicos.taller_id', 'talleres.id')
    .select('mecanicos.*', 'talleres.nombre as taller_nombre')
    .orderBy('apellido').orderBy('nombre');
  const accesos = await db('usuarios').whereNotNull('mecanico_id').select('mecanico_id', 'usuario');
  const mapa = new Map(accesos.map((a) => [Number(a.mecanico_id), a.usuario]));
  res.json(rows.map((m) => ({ ...mecanicoOut(m), accesoUsuario: mapa.get(Number(m.id)) || null })));
});

app.post('/api/mecanicos', verificarToken, soloStaff, async (req, res) => {
  const { nombre, apellido, telefono, especialidad, tallerId, valorHora } = req.body || {};
  if (!nombre?.trim() || !apellido?.trim()) return res.status(400).json({ error: 'Nombre y apellido requeridos' });
  const [row] = await db('mecanicos').insert({
    nombre: nombre.trim(), apellido: apellido.trim(),
    telefono: telefono?.trim() || null, especialidad: especialidad?.trim() || null,
    taller_id: tallerId || null, valor_hora: valorHora === '' || valorHora == null ? null : valorHora,
  }).returning('*');
  res.status(201).json(mecanicoOut(row));
});

app.put('/api/mecanicos/:id', verificarToken, soloStaff, async (req, res) => {
  const { nombre, apellido, telefono, especialidad, activo, tallerId, valorHora } = req.body || {};
  const data = {};
  if (nombre !== undefined) data.nombre = nombre.trim();
  if (apellido !== undefined) data.apellido = apellido.trim();
  if (telefono !== undefined) data.telefono = telefono?.trim() || null;
  if (especialidad !== undefined) data.especialidad = especialidad?.trim() || null;
  if (activo !== undefined) data.activo = !!activo;
  if (tallerId !== undefined) data.taller_id = tallerId || null;
  if (valorHora !== undefined) data.valor_hora = valorHora === '' || valorHora === null ? null : valorHora;
  const [row] = await db('mecanicos').where({ id: req.params.id }).update(data).returning('*');
  if (!row) return res.status(404).json({ error: 'Mecánico no encontrado' });
  res.json(mecanicoOut(row));
});

app.delete('/api/mecanicos/:id', verificarToken, soloStaff, async (req, res) => {
  const n = await db('mecanicos').where({ id: req.params.id }).del();
  if (!n) return res.status(404).json({ error: 'Mecánico no encontrado' });
  res.json({ ok: true });
});

app.post('/api/mecanicos/:id/acceso', verificarToken, soloStaff, async (req, res) => {
  const { usuario, password } = req.body || {};
  const mec = await db('mecanicos').where({ id: req.params.id }).first();
  if (!mec) return res.status(404).json({ error: 'Mecánico no encontrado' });
  const existente = await db('usuarios').where({ mecanico_id: mec.id }).first();
  if (existente) {
    const data = {};
    if (usuario?.trim()) data.usuario = usuario.trim();
    if (password) data.password_hash = await bcrypt.hash(password, 10);
    if (Object.keys(data).length) await db('usuarios').where({ id: existente.id }).update(data);
    return res.json({ ok: true });
  }
  if (!usuario?.trim() || !password) return res.status(400).json({ error: 'Usuario y contraseña requeridos' });
  const choque = await db('usuarios').where({ usuario: usuario.trim() }).first();
  if (choque) return res.status(409).json({ error: 'Ese usuario ya existe' });
  await db('usuarios').insert({
    usuario: usuario.trim(), password_hash: await bcrypt.hash(password, 10),
    nombre: `${mec.nombre} ${mec.apellido}`, rol: 'mecanico', mecanico_id: mec.id,
  });
  res.status(201).json({ ok: true });
});

// ---------- Talleres (sucursales) ----------
// GET abierto a todos los roles: el cliente lo necesita para elegir sucursal al agendar
app.get('/api/talleres', verificarToken, async (_req, res) => {
  const rows = await db('talleres').orderBy('id');
  res.json(rows.map(tallerOut));
});

app.post('/api/talleres', verificarToken, soloStaff, async (req, res) => {
  const { nombre, direccion, telefono } = req.body || {};
  if (!nombre?.trim()) return res.status(400).json({ error: 'Nombre requerido' });
  const [row] = await db('talleres').insert({
    nombre: nombre.trim(), direccion: direccion?.trim() || null, telefono: telefono?.trim() || null,
  }).returning('*');
  res.status(201).json(tallerOut(row));
});

app.put('/api/talleres/:id', verificarToken, soloStaff, async (req, res) => {
  const { nombre, direccion, telefono, activo } = req.body || {};
  const data = {};
  if (nombre !== undefined) data.nombre = nombre.trim();
  if (direccion !== undefined) data.direccion = direccion?.trim() || null;
  if (telefono !== undefined) data.telefono = telefono?.trim() || null;
  if (activo !== undefined) data.activo = !!activo;
  const [row] = await db('talleres').where({ id: req.params.id }).update(data).returning('*');
  if (!row) return res.status(404).json({ error: 'Taller no encontrado' });
  res.json(tallerOut(row));
});

app.delete('/api/talleres/:id', verificarToken, soloStaff, async (req, res) => {
  const n = await db('talleres').where({ id: req.params.id }).del();
  if (!n) return res.status(404).json({ error: 'Taller no encontrado' });
  res.json({ ok: true });
});

// ---------- Equipos de mecánicos (grupo + jefe) ----------
app.get('/api/equipos', verificarToken, soloStaff, async (_req, res) => {
  const rows = await db('equipos')
    .leftJoin('mecanicos', 'equipos.jefe_id', 'mecanicos.id')
    .leftJoin('talleres', 'equipos.taller_id', 'talleres.id')
    .select('equipos.*',
      db.raw("coalesce(mecanicos.nombre || ' ' || mecanicos.apellido, null) as jefe_nombre"),
      'talleres.nombre as taller_nombre')
    .orderBy('equipos.id');
  const miembros = await db('equipo_miembros')
    .join('mecanicos', 'equipo_miembros.mecanico_id', 'mecanicos.id')
    .select('equipo_miembros.equipo_id', 'mecanicos.id', 'mecanicos.nombre', 'mecanicos.apellido');
  const mapa = {};
  for (const m of miembros) (mapa[m.equipo_id] ||= []).push({ id: m.id, nombre: `${m.nombre} ${m.apellido}` });
  res.json(rows.map((e) => equipoOut(e, mapa[e.id] || [])));
});

app.post('/api/equipos', verificarToken, soloStaff, async (req, res) => {
  const { nombre, tallerId, jefeId, miembros } = req.body || {};
  if (!nombre?.trim()) return res.status(400).json({ error: 'Nombre requerido' });
  const [row] = await db('equipos').insert({
    nombre: nombre.trim(), taller_id: tallerId || null, jefe_id: jefeId || null,
  }).returning('*');
  if (Array.isArray(miembros)) await setMiembros(row.id, miembros);
  res.status(201).json(equipoOut(row, await miembrosDe(row.id)));
});

app.put('/api/equipos/:id', verificarToken, soloStaff, async (req, res) => {
  const { nombre, tallerId, jefeId, activo, miembros } = req.body || {};
  const data = {};
  if (nombre !== undefined) data.nombre = nombre.trim();
  if (tallerId !== undefined) data.taller_id = tallerId || null;
  if (jefeId !== undefined) data.jefe_id = jefeId || null;
  if (activo !== undefined) data.activo = !!activo;
  const [row] = await db('equipos').where({ id: req.params.id }).update(data).returning('*');
  if (!row) return res.status(404).json({ error: 'Equipo no encontrado' });
  if (Array.isArray(miembros)) await setMiembros(row.id, miembros);
  res.json(equipoOut(row, await miembrosDe(row.id)));
});

app.delete('/api/equipos/:id', verificarToken, soloStaff, async (req, res) => {
  const n = await db('equipos').where({ id: req.params.id }).del();
  if (!n) return res.status(404).json({ error: 'Equipo no encontrado' });
  res.json({ ok: true });
});

// ---------- Órdenes de trabajo ----------
app.get('/api/ordenes', verificarToken, soloStaff, async (req, res) => {
  let q = db('ordenes');
  if (req.query.estado) q = q.where('ordenes.estado', req.query.estado);
  if (req.query.clienteId) q = q.where('ordenes.cliente_id', req.query.clienteId);
  if (req.query.vehiculoId) q = q.where('ordenes.vehiculo_id', req.query.vehiculoId);
  res.json(await ordenesConJoin(q.orderBy('ordenes.id', 'desc')));
});

app.post('/api/ordenes', verificarToken, soloStaff, async (req, res) => {
  const { vehiculoId, mecanicoId, tallerId, motivo, kmIngreso, prioridad, observaciones } = req.body || {};
  if (!vehiculoId) return res.status(400).json({ error: 'Vehículo requerido' });
  const vehiculo = await db('vehiculos').where({ id: vehiculoId }).first();
  if (!vehiculo) return res.status(404).json({ error: 'Vehículo no encontrado' });
  const [row] = await db('ordenes').insert({
    vehiculo_id: vehiculoId, cliente_id: vehiculo.cliente_id,
    mecanico_id: mecanicoId || null, taller_id: tallerId || null,
    motivo: motivo?.trim() || null,
    km_ingreso: kmIngreso || null, prioridad: prioridad || 'normal',
    observaciones: observaciones?.trim() || null, estado: 'recepcion',
  }).returning('*');
  await registrarSeguimiento(row.id, 'recepcion', motivo?.trim() || 'Vehículo recepcionado');
  res.status(201).json(ordenOut(row));
});

app.put('/api/ordenes/:id', verificarToken, soloStaff, async (req, res) => {
  const { vehiculoId, mecanicoId, tallerId, motivo, kmIngreso, prioridad, observaciones } = req.body || {};
  const data = {};
  if (vehiculoId !== undefined) {
    const vehiculo = await db('vehiculos').where({ id: vehiculoId }).first();
    if (!vehiculo) return res.status(404).json({ error: 'Vehículo no encontrado' });
    data.vehiculo_id = vehiculoId;
    data.cliente_id = vehiculo.cliente_id;
  }
  if (mecanicoId !== undefined) data.mecanico_id = mecanicoId || null;
  if (tallerId !== undefined) data.taller_id = tallerId || null;
  if (motivo !== undefined) data.motivo = motivo?.trim() || null;
  if (kmIngreso !== undefined) data.km_ingreso = kmIngreso || null;
  if (prioridad !== undefined) data.prioridad = prioridad;
  if (observaciones !== undefined) data.observaciones = observaciones?.trim() || null;
  const [row] = await db('ordenes').where({ id: req.params.id }).update(data).returning('*');
  if (!row) return res.status(404).json({ error: 'Orden no encontrada' });
  res.json(ordenOut(row));
});

// Cambio de estado (kanban). Registra en seguimiento.
app.put('/api/ordenes/:id/estado', verificarToken, async (req, res) => {
  const { estado, nota } = req.body || {};
  if (!ESTADOS_ORDEN.includes(estado)) return res.status(400).json({ error: 'Estado inválido' });
  const orden = await db('ordenes').where({ id: req.params.id }).first();
  if (!orden) return res.status(404).json({ error: 'Orden no encontrada' });
  // mecánico solo puede tocar sus órdenes y solo entre estados de trabajo
  if (req.usuario.rol === 'mecanico') {
    if (!(await mecanicoAsignado(orden, req.usuario.mecanicoId)))
      return res.status(403).json({ error: 'No es tu orden' });
    if (!['en_trabajo', 'pausado', 'terminado'].includes(estado))
      return res.status(403).json({ error: 'Estado no permitido para mecánico' });
  } else if (req.usuario.rol !== 'staff') {
    return res.status(403).json({ error: 'Sin permisos' });
  }
  const data = { estado };
  if (estado === 'entregado') data.fecha_entrega = new Date();
  const [row] = await db('ordenes').where({ id: orden.id }).update(data).returning('*');
  if (row.estado !== orden.estado || nota)
    await registrarSeguimiento(orden.id, estado, nota || null, req.usuario.rol === 'mecanico' ? 'mecanico' : 'staff');
  res.json(ordenOut(row));
});

app.delete('/api/ordenes/:id', verificarToken, soloStaff, async (req, res) => {
  const evs = await db('evidencias').where({ orden_id: req.params.id }).select('ruta');
  const n = await db('ordenes').where({ id: req.params.id }).del();
  if (!n) return res.status(404).json({ error: 'Orden no encontrada' });
  evs.forEach((e) => r2Borrar(e.ruta));
  res.json({ ok: true });
});

// Seguimiento (timeline)
app.get('/api/ordenes/:id/seguimiento', verificarToken, async (req, res) => {
  const orden = await db('ordenes').where({ id: req.params.id }).first();
  if (!orden) return res.status(404).json({ error: 'Orden no encontrada' });
  if (req.usuario.rol === 'cliente' && Number(orden.cliente_id) !== Number(req.usuario.clienteId))
    return res.status(403).json({ error: 'No es tu orden' });
  const rows = await db('orden_seguimiento').where({ orden_id: orden.id }).orderBy('id', 'desc');
  res.json(rows.map(seguimientoOut));
});

app.post('/api/ordenes/:id/nota', verificarToken, async (req, res) => {
  const { nota } = req.body || {};
  if (!nota?.trim()) return res.status(400).json({ error: 'Nota requerida' });
  const orden = await db('ordenes').where({ id: req.params.id }).first();
  if (!orden) return res.status(404).json({ error: 'Orden no encontrada' });
  const quien = req.usuario.rol === 'mecanico' ? 'mecanico' : req.usuario.rol === 'cliente' ? 'cliente' : 'staff';
  if (quien === 'mecanico' && !(await mecanicoAsignado(orden, req.usuario.mecanicoId)))
    return res.status(403).json({ error: 'No es tu orden' });
  if (quien === 'cliente') return res.status(403).json({ error: 'Sin permisos' });
  await registrarSeguimiento(orden.id, orden.estado, nota.trim(), quien);
  res.status(201).json({ ok: true });
});

// ---------- Agendamientos (turnos) ----------
app.get('/api/agendamientos', verificarToken, soloStaff, async (req, res) => {
  let q = db('agendamientos');
  if (req.query.estado) q = q.where('agendamientos.estado', req.query.estado);
  if (req.query.clienteId) q = q.where('agendamientos.cliente_id', req.query.clienteId);
  if (req.query.desde) q = q.where('agendamientos.fecha_hora', '>=', req.query.desde);
  if (req.query.hasta) q = q.where('agendamientos.fecha_hora', '<=', req.query.hasta);
  res.json(await agendamientosConJoin(q.orderBy('agendamientos.fecha_hora', 'desc')));
});

app.post('/api/agendamientos', verificarToken, soloStaff, async (req, res) => {
  const { clienteId, vehiculoId, tallerId, fechaHora, motivo, nota } = req.body || {};
  if (!clienteId || !vehiculoId || !fechaHora)
    return res.status(400).json({ error: 'Cliente, vehículo y fecha/hora requeridos' });
  const vehiculo = await db('vehiculos').where({ id: vehiculoId }).first();
  if (!vehiculo || Number(vehiculo.cliente_id) !== Number(clienteId))
    return res.status(400).json({ error: 'Ese vehículo no pertenece al cliente' });
  const [row] = await db('agendamientos').insert({
    cliente_id: clienteId, vehiculo_id: vehiculoId, taller_id: tallerId || null,
    fecha_hora: fechaHora, motivo: motivo?.trim() || null, nota: nota?.trim() || null,
    estado: 'confirmado', creado_por: 'staff',
  }).returning('*');
  res.status(201).json(agendamientoOut(row));
});

app.put('/api/agendamientos/:id', verificarToken, soloStaff, async (req, res) => {
  const a = await db('agendamientos').where({ id: req.params.id }).first();
  if (!a) return res.status(404).json({ error: 'Agendamiento no encontrado' });
  const { vehiculoId, tallerId, fechaHora, motivo, nota } = req.body || {};
  const data = {};
  if (vehiculoId !== undefined) {
    const vehiculo = await db('vehiculos').where({ id: vehiculoId }).first();
    if (!vehiculo || Number(vehiculo.cliente_id) !== Number(a.cliente_id))
      return res.status(400).json({ error: 'Ese vehículo no pertenece al cliente' });
    data.vehiculo_id = vehiculoId;
  }
  if (tallerId !== undefined) data.taller_id = tallerId || null;
  if (fechaHora !== undefined) data.fecha_hora = fechaHora;
  if (motivo !== undefined) data.motivo = motivo?.trim() || null;
  if (nota !== undefined) data.nota = nota?.trim() || null;
  const [row] = await db('agendamientos').where({ id: a.id }).update(data).returning('*');
  res.json(agendamientoOut(row));
});

// confirmar | cancelar | ausente | pendiente (completado se setea al recepcionar)
app.put('/api/agendamientos/:id/estado', verificarToken, soloStaff, async (req, res) => {
  const { estado, nota } = req.body || {};
  if (!['pendiente', 'confirmado', 'cancelado', 'ausente'].includes(estado))
    return res.status(400).json({ error: 'Estado inválido' });
  const data = { estado };
  if (nota !== undefined) data.nota = nota?.trim() || null;
  const [row] = await db('agendamientos').where({ id: req.params.id }).update(data).returning('*');
  if (!row) return res.status(404).json({ error: 'Agendamiento no encontrado' });
  res.json(agendamientoOut(row));
});

// El turno llega al taller → genera la orden de trabajo vinculada
app.post('/api/agendamientos/:id/recepcionar', verificarToken, soloStaff, async (req, res) => {
  const a = await db('agendamientos').where({ id: req.params.id }).first();
  if (!a) return res.status(404).json({ error: 'Agendamiento no encontrado' });
  if (a.estado === 'completado') return res.status(409).json({ error: 'El turno ya fue recepcionado' });
  if (a.estado === 'cancelado') return res.status(409).json({ error: 'El turno está cancelado' });
  const { mecanicoId, kmIngreso, prioridad, observaciones } = req.body || {};
  const [orden] = await db('ordenes').insert({
    vehiculo_id: a.vehiculo_id, cliente_id: a.cliente_id,
    mecanico_id: mecanicoId || null, taller_id: a.taller_id, agendamiento_id: a.id,
    motivo: a.motivo, km_ingreso: kmIngreso || null, prioridad: prioridad || 'normal',
    observaciones: observaciones?.trim() || null, estado: 'recepcion',
  }).returning('*');
  await db('agendamientos').where({ id: a.id }).update({ estado: 'completado', orden_id: orden.id });
  await registrarSeguimiento(orden.id, 'recepcion',
    `Ingreso por agendamiento #${a.id}${a.motivo ? `: ${a.motivo}` : ''}`);
  res.status(201).json(ordenOut(orden));
});

// ---------- Trabajos de la orden (asignados a mecánico o equipo) ----------
app.get('/api/ordenes/:id/trabajos', verificarToken, async (req, res) => {
  const orden = await db('ordenes').where({ id: req.params.id }).first();
  if (!orden) return res.status(404).json({ error: 'Orden no encontrada' });
  if (req.usuario.rol === 'cliente' && Number(orden.cliente_id) !== Number(req.usuario.clienteId))
    return res.status(403).json({ error: 'No es tu orden' });
  let q = db('orden_trabajos').where('orden_trabajos.orden_id', orden.id);
  // el mecánico solo ve sus trabajos (directos o vía equipo)
  if (req.usuario.rol === 'mecanico') {
    q = q.where(function () {
      this.where('orden_trabajos.mecanico_id', req.usuario.mecanicoId)
        .orWhereIn('orden_trabajos.equipo_id',
          db('equipo_miembros').where({ mecanico_id: req.usuario.mecanicoId }).select('equipo_id'));
    });
  }
  const rows = await q
    .leftJoin('mecanicos', 'orden_trabajos.mecanico_id', 'mecanicos.id')
    .leftJoin('equipos', 'orden_trabajos.equipo_id', 'equipos.id')
    .select('orden_trabajos.*',
      db.raw("coalesce(mecanicos.nombre || ' ' || mecanicos.apellido, null) as mecanico_nombre"),
      'equipos.nombre as equipo_nombre')
    .orderBy('orden_trabajos.orden').orderBy('orden_trabajos.id');
  const eventos = rows.length
    ? await db('trabajo_eventos')
        .leftJoin('mecanicos', 'trabajo_eventos.mecanico_id', 'mecanicos.id')
        .whereIn('trabajo_eventos.trabajo_id', rows.map((t) => t.id))
        .select('trabajo_eventos.*',
          db.raw("coalesce(mecanicos.nombre || ' ' || mecanicos.apellido, null) as mecanico_nombre"))
    : [];
  const porTrabajo = new Map();
  for (const ev of eventos) {
    const k = Number(ev.trabajo_id);
    porTrabajo.set(k, [...(porTrabajo.get(k) || []), ev]);
  }
  res.json(rows.map((t) => trabajoOut(t, resumirHoras(porTrabajo.get(Number(t.id)) || []))));
});

app.post('/api/ordenes/:id/trabajos', verificarToken, soloStaff, async (req, res) => {
  const orden = await db('ordenes').where({ id: req.params.id }).first();
  if (!orden) return res.status(404).json({ error: 'Orden no encontrada' });
  const { descripcion, mecanicoId, equipoId, orden: pos, valorHora, horasLts } = req.body || {};
  if (!descripcion?.trim()) return res.status(400).json({ error: 'Descripción requerida' });
  // tarifa default: la del mecánico asignado, si no se especificó una
  let tarifa = valorHora === '' || valorHora == null ? null : valorHora;
  if (tarifa == null && mecanicoId) {
    const mec = await db('mecanicos').where({ id: mecanicoId }).first('valor_hora');
    tarifa = mec?.valor_hora ?? null;
  }
  const [row] = await db('orden_trabajos').insert({
    orden_id: orden.id, descripcion: descripcion.trim(),
    mecanico_id: mecanicoId || null, equipo_id: equipoId || null, orden: pos || 0,
    valor_hora: tarifa,
    horas_lts: horasLts === '' || horasLts == null ? null : horasLts,
  }).returning('*');
  res.status(201).json(trabajoOut(row));
});

app.put('/api/trabajos/:id', verificarToken, soloStaff, async (req, res) => {
  const { descripcion, mecanicoId, equipoId, orden: pos, valorHora, horasLts } = req.body || {};
  const data = {};
  if (descripcion !== undefined) data.descripcion = descripcion.trim();
  if (mecanicoId !== undefined) data.mecanico_id = mecanicoId || null;
  if (equipoId !== undefined) data.equipo_id = equipoId || null;
  if (pos !== undefined) data.orden = pos;
  if (valorHora !== undefined) data.valor_hora = valorHora === '' || valorHora === null ? null : valorHora;
  if (horasLts !== undefined) data.horas_lts = horasLts === '' || horasLts === null ? null : horasLts;
  const [row] = await db('orden_trabajos').where({ id: req.params.id }).update(data).returning('*');
  if (!row) return res.status(404).json({ error: 'Trabajo no encontrado' });
  res.json(trabajoOut(row));
});

app.delete('/api/trabajos/:id', verificarToken, soloStaff, async (req, res) => {
  const n = await db('orden_trabajos').where({ id: req.params.id }).del();
  if (!n) return res.status(404).json({ error: 'Trabajo no encontrado' });
  res.json({ ok: true });
});

// Bitácora de tiempos de un trabajo
app.get('/api/trabajos/:id/eventos', verificarToken, async (req, res) => {
  const trabajo = await db('orden_trabajos').where({ id: req.params.id }).first();
  if (!trabajo) return res.status(404).json({ error: 'Trabajo no encontrado' });
  const orden = await db('ordenes').where({ id: trabajo.orden_id }).first();
  if (req.usuario.rol === 'cliente' && Number(orden.cliente_id) !== Number(req.usuario.clienteId))
    return res.status(403).json({ error: 'No es tu orden' });
  if (req.usuario.rol === 'mecanico' && !(await mecanicoAsignado(orden, req.usuario.mecanicoId)))
    return res.status(403).json({ error: 'No es tu orden' });
  const rows = await db('trabajo_eventos')
    .leftJoin('mecanicos', 'trabajo_eventos.mecanico_id', 'mecanicos.id')
    .where('trabajo_eventos.trabajo_id', trabajo.id)
    .select('trabajo_eventos.*',
      db.raw("coalesce(mecanicos.nombre || ' ' || mecanicos.apellido, null) as mecanico_nombre"))
    .orderBy('trabajo_eventos.id', 'desc');
  res.json(rows.map(eventoOut));
});

// El mecánico marca inicio / pausa / reanudar / fin → mueve el trabajo y deja registro
app.post('/api/trabajos/:id/evento', verificarToken, async (req, res) => {
  const { evento, nota } = req.body || {};
  const tr = EVENTOS_TRABAJO[evento];
  if (!tr) return res.status(400).json({ error: 'Evento inválido (inicio | pausa | reanudar | fin)' });
  const trabajo = await db('orden_trabajos').where({ id: req.params.id }).first();
  if (!trabajo) return res.status(404).json({ error: 'Trabajo no encontrado' });
  if (req.usuario.rol === 'cliente') return res.status(403).json({ error: 'Sin permisos' });
  if (req.usuario.rol === 'mecanico' && !(await mecanicoAsignadoATrabajo(trabajo, req.usuario.mecanicoId)))
    return res.status(403).json({ error: 'No es tu trabajo' });
  if (!tr.desde.includes(trabajo.estado))
    return res.status(409).json({ error: `No se puede '${evento}' un trabajo en estado '${trabajo.estado}'` });
  const ahora = new Date();
  const data = { estado: tr.a };
  if (evento === 'inicio' && !trabajo.iniciado_en) data.iniciado_en = ahora;
  if (evento === 'fin') data.terminado_en = ahora;
  const [row] = await db('orden_trabajos').where({ id: trabajo.id }).update(data).returning('*');
  await db('trabajo_eventos').insert({
    trabajo_id: trabajo.id, mecanico_id: req.usuario.mecanicoId || trabajo.mecanico_id,
    evento, nota: nota?.trim() || null,
  });
  const orden = await db('ordenes').where({ id: trabajo.orden_id }).first();
  await registrarSeguimiento(orden.id, orden.estado,
    `Trabajo «${trabajo.descripcion}» ${tr.texto}${nota?.trim() ? `: ${nota.trim()}` : ''}`,
    req.usuario.rol === 'mecanico' ? 'mecanico' : 'staff');
  res.json(trabajoOut(row));
});

// ---------- Presupuestos ----------
app.get('/api/ordenes/:id/presupuesto', verificarToken, async (req, res) => {
  const orden = await db('ordenes').where({ id: req.params.id }).first();
  if (!orden) return res.status(404).json({ error: 'Orden no encontrada' });
  if (req.usuario.rol === 'cliente' && Number(orden.cliente_id) !== Number(req.usuario.clienteId))
    return res.status(403).json({ error: 'No es tu orden' });
  const p = await db('presupuestos').where({ orden_id: orden.id }).orderBy('id', 'desc').first();
  if (!p) return res.json(null);
  const items = await db('presupuesto_items').where({ presupuesto_id: p.id }).orderBy('id');
  const pago = await db('pagos').where({ presupuesto_id: p.id }).orderBy('id', 'desc').first();
  res.json(presupuestoOut(p, items, pago));
});

app.post('/api/ordenes/:id/presupuesto', verificarToken, soloStaff, async (req, res) => {
  const orden = await db('ordenes').where({ id: req.params.id }).first();
  if (!orden) return res.status(404).json({ error: 'Orden no encontrada' });
  const abierto = await db('presupuestos').where({ orden_id: orden.id }).whereIn('estado', ['borrador', 'enviado']).first();
  if (abierto) return res.status(409).json({ error: 'Ya hay un presupuesto abierto para esta orden' });
  const [p] = await db('presupuestos').insert({ orden_id: orden.id, nota: req.body?.nota?.trim() || null }).returning('*');
  res.status(201).json(presupuestoOut(p, []));
});

app.put('/api/presupuestos/:id', verificarToken, soloStaff, async (req, res) => {
  const p = await db('presupuestos').where({ id: req.params.id }).first();
  if (!p) return res.status(404).json({ error: 'Presupuesto no encontrado' });
  if (p.estado !== 'borrador') return res.status(409).json({ error: 'Solo se edita un presupuesto en borrador' });
  const { items, nota } = req.body || {};
  await db('presupuesto_items').where({ presupuesto_id: p.id }).del();
  if (Array.isArray(items) && items.length) {
    await db('presupuesto_items').insert(items.filter((i) => i.descripcion?.trim()).map((i) => ({
      presupuesto_id: p.id,
      descripcion: i.descripcion.trim(),
      tipo: ['mano_obra', 'repuesto', 'insumo', 'otro'].includes(i.tipo) ? i.tipo : 'mano_obra',
      cantidad: i.cantidad || 1,
      precio_unit: i.precioUnit ?? i.precio_unit ?? 0,
      trabajo_id: i.trabajoId ?? i.trabajo_id ?? null,
      mecanico_id: i.mecanicoId ?? i.mecanico_id ?? null,
    })));
  }
  if (nota !== undefined) await db('presupuestos').where({ id: p.id }).update({ nota: nota?.trim() || null });
  const items2 = await db('presupuesto_items').where({ presupuesto_id: p.id }).orderBy('id');
  res.json(presupuestoOut({ ...p, nota: nota ?? p.nota }, items2));
});

// Enviar al cliente → orden pasa a estado 'presupuesto'
app.post('/api/presupuestos/:id/enviar', verificarToken, soloStaff, async (req, res) => {
  const p = await db('presupuestos').where({ id: req.params.id }).first();
  if (!p) return res.status(404).json({ error: 'Presupuesto no encontrado' });
  if (p.estado !== 'borrador') return res.status(409).json({ error: 'El presupuesto ya fue enviado' });
  const items = await db('presupuesto_items').where({ presupuesto_id: p.id });
  if (!items.length) return res.status(400).json({ error: 'Agregá al menos un ítem antes de enviar' });
  await db('presupuestos').where({ id: p.id }).update({ estado: 'enviado' });
  await db('ordenes').where({ id: p.orden_id }).update({ estado: 'presupuesto' });
  await registrarSeguimiento(p.orden_id, 'presupuesto', 'Presupuesto enviado al cliente para aprobación');
  res.json({ ok: true });
});

// Cliente aprueba/rechaza (o staff si el cliente dio OK verbal)
app.post('/api/presupuestos/:id/responder', verificarToken, async (req, res) => {
  const { respuesta, nota } = req.body || {};
  if (!['aprobado', 'rechazado'].includes(respuesta)) return res.status(400).json({ error: 'Respuesta inválida' });
  const p = await db('presupuestos').where({ id: req.params.id }).first();
  if (!p) return res.status(404).json({ error: 'Presupuesto no encontrado' });
  if (p.estado !== 'enviado') return res.status(409).json({ error: 'El presupuesto ya fue respondido' });
  const orden = await db('ordenes').where({ id: p.orden_id }).first();
  if (req.usuario.rol === 'cliente' && Number(orden.cliente_id) !== Number(req.usuario.clienteId))
    return res.status(403).json({ error: 'No es tu presupuesto' });
  if (req.usuario.rol === 'mecanico') return res.status(403).json({ error: 'Sin permisos' });
  const quien = req.usuario.rol === 'cliente' ? 'cliente' : 'staff';
  await db('presupuestos').where({ id: p.id }).update({ estado: respuesta, respondido_en: new Date() });
  const nuevoEstado = respuesta === 'aprobado' ? 'aprobado' : 'recepcion';
  await db('ordenes').where({ id: p.orden_id }).update({ estado: nuevoEstado });
  await registrarSeguimiento(p.orden_id, nuevoEstado,
    `Presupuesto ${respuesta === 'aprobado' ? 'APROBADO' : 'RECHAZADO'} por ${quien === 'cliente' ? 'el cliente' : 'el taller'}${nota ? `: ${nota}` : ''}`, quien);
  res.json({ ok: true, estado: nuevoEstado });
});

// Importa la mano de obra registrada en los trabajos de la orden.
// Lo que se factura son las horas LTS (tempario) que cargó el jefe; si el
// trabajo no tiene LTS se usan las horas reales cronometradas por mecánico.
// La tarifa es la del trabajo, o la del mecánico si el trabajo no tiene.
app.post('/api/presupuestos/:id/importar-mano-obra', verificarToken, soloStaff, async (req, res) => {
  const p = await db('presupuestos').where({ id: req.params.id }).first();
  if (!p) return res.status(404).json({ error: 'Presupuesto no encontrado' });
  if (p.estado !== 'borrador') return res.status(409).json({ error: 'Solo se importa a un presupuesto en borrador' });
  const trabajos = await db('orden_trabajos').where({ orden_id: p.orden_id });
  if (!trabajos.length) return res.status(400).json({ error: 'La orden no tiene trabajos cargados' });
  const yaImportados = new Set(
    (await db('presupuesto_items').where({ presupuesto_id: p.id }).whereNotNull('trabajo_id'))
      .map((i) => Number(i.trabajo_id)));
  const eventos = await db('trabajo_eventos')
    .leftJoin('mecanicos', 'trabajo_eventos.mecanico_id', 'mecanicos.id')
    .whereIn('trabajo_eventos.trabajo_id', trabajos.map((t) => t.id))
    .select('trabajo_eventos.*',
      db.raw("coalesce(mecanicos.nombre || ' ' || mecanicos.apellido, null) as mecanico_nombre"));
  const porTrabajo = new Map();
  for (const ev of eventos) {
    const k = Number(ev.trabajo_id);
    porTrabajo.set(k, [...(porTrabajo.get(k) || []), ev]);
  }
  const tarifaMecanico = new Map(
    (await db('mecanicos').select('id', 'valor_hora')).map((m) => [Number(m.id), m.valor_hora]));
  const nuevos = [];
  for (const t of trabajos) {
    if (yaImportados.has(Number(t.id))) continue;
    const lts = Number(t.horas_lts);
    if (lts > 0) {
      // horas del tempario: un ítem por trabajo (lo que se cobra)
      nuevos.push({
        presupuesto_id: p.id, trabajo_id: t.id, mecanico_id: t.mecanico_id,
        descripcion: `Mano de obra — ${t.descripcion} — ${lts} LTS`,
        tipo: 'mano_obra', cantidad: lts,
        precio_unit: t.valor_hora ?? tarifaMecanico.get(Number(t.mecanico_id)) ?? 0,
      });
      continue;
    }
    // sin LTS: horas reales por mecánico
    const { porMecanico } = resumirHoras(porTrabajo.get(Number(t.id)) || []);
    for (const pm of porMecanico) {
      const horas = Math.round((pm.minutos / 60) * 100) / 100;
      if (horas <= 0) continue;
      nuevos.push({
        presupuesto_id: p.id, trabajo_id: t.id, mecanico_id: pm.mecanicoId,
        descripcion: `Mano de obra — ${t.descripcion}${pm.nombre ? ` (${pm.nombre})` : ''} — ${horas} h`,
        tipo: 'mano_obra', cantidad: horas,
        precio_unit: t.valor_hora ?? tarifaMecanico.get(Number(pm.mecanicoId)) ?? 0,
      });
    }
  }
  if (!nuevos.length)
    return res.status(400).json({ error: 'No hay horas nuevas para importar (ya importadas, sin LTS ni tiempo registrado)' });
  await db('presupuesto_items').insert(nuevos);
  const items = await db('presupuesto_items').where({ presupuesto_id: p.id }).orderBy('id');
  const pago = await db('pagos').where({ presupuesto_id: p.id }).orderBy('id', 'desc').first();
  res.json(presupuestoOut(p, items, pago));
});

// Genera la factura (pago pendiente) a partir del presupuesto aprobado
app.post('/api/presupuestos/:id/facturar', verificarToken, soloStaff, async (req, res) => {
  const p = await db('presupuestos').where({ id: req.params.id }).first();
  if (!p) return res.status(404).json({ error: 'Presupuesto no encontrado' });
  if (p.estado !== 'aprobado')
    return res.status(409).json({ error: 'La factura se genera desde un presupuesto aprobado' });
  const existente = await db('pagos').where({ presupuesto_id: p.id }).first();
  if (existente) return res.status(409).json({ error: 'Este presupuesto ya fue facturado' });
  const items = await db('presupuesto_items').where({ presupuesto_id: p.id });
  const total = items.reduce((a, i) => a + Number(i.cantidad) * Number(i.precio_unit), 0);
  if (!(total > 0)) return res.status(400).json({ error: 'El presupuesto no tiene ítems con monto' });
  const orden = await db('ordenes').where({ id: p.orden_id }).first();
  const [row] = await db('pagos').insert({
    cliente_id: orden.cliente_id, orden_id: orden.id, presupuesto_id: p.id,
    taller_id: orden.taller_id || null, monto: total,
    detalle: `Factura orden #${orden.id} — presupuesto #${p.id}`,
    estado: 'pendiente', registrado_por: 'staff',
  }).returning('*');
  await registrarSeguimiento(orden.id, orden.estado, `Factura generada por ${total.toLocaleString('es-PY')} Gs`);
  res.status(201).json(pagoOut(row));
});

// ---------- Evidencias (R2) ----------
app.get('/api/ordenes/:id/evidencias', verificarToken, async (req, res) => {
  const orden = await db('ordenes').where({ id: req.params.id }).first();
  if (!orden) return res.status(404).json({ error: 'Orden no encontrada' });
  if (req.usuario.rol === 'cliente' && Number(orden.cliente_id) !== Number(req.usuario.clienteId))
    return res.status(403).json({ error: 'No es tu orden' });
  const rows = await db('evidencias').where({ orden_id: orden.id }).orderBy('id', 'desc');
  res.json(await Promise.all(rows.map(async (e) => evidenciaOut(e, await r2UrlFirmada(e.ruta)))));
});

app.post('/api/ordenes/:id/evidencias', verificarToken, upload.single('archivo'), async (req, res) => {
  const orden = await db('ordenes').where({ id: req.params.id }).first();
  if (!orden) return res.status(404).json({ error: 'Orden no encontrada' });
  if (!req.file) return res.status(400).json({ error: 'Archivo requerido' });
  const quien = req.usuario.rol === 'mecanico' ? 'mecanico' : 'staff';
  if (quien === 'mecanico' && !(await mecanicoAsignado(orden, req.usuario.mecanicoId)))
    return res.status(403).json({ error: 'No es tu orden' });
  if (req.usuario.rol === 'cliente') return res.status(403).json({ error: 'Sin permisos' });
  const tipo = ['recepcion', 'trabajo', 'entrega'].includes(req.body?.tipo) ? req.body.tipo : 'trabajo';
  let trabajoId = null;
  if (req.body?.trabajoId) {
    const trabajo = await db('orden_trabajos').where({ id: req.body.trabajoId }).first();
    if (!trabajo || Number(trabajo.orden_id) !== Number(orden.id))
      return res.status(400).json({ error: 'Ese trabajo no pertenece a la orden' });
    trabajoId = trabajo.id;
  }
  const ext = (req.file.originalname.split('.').pop() || 'jpg').toLowerCase();
  const ruta = `ordenes/${orden.id}/${tipo}-${Date.now()}.${ext}`;
  await r2Subir(ruta, req.file.buffer, req.file.mimetype);
  const [row] = await db('evidencias').insert({
    orden_id: orden.id, trabajo_id: trabajoId, tipo, ruta,
    descripcion: req.body?.descripcion?.trim() || null, subido_por: quien,
  }).returning('*');
  res.status(201).json(evidenciaOut(row, await r2UrlFirmada(ruta)));
});

app.delete('/api/evidencias/:id', verificarToken, soloStaff, async (req, res) => {
  const ev = await db('evidencias').where({ id: req.params.id }).first();
  if (!ev) return res.status(404).json({ error: 'Evidencia no encontrada' });
  await db('evidencias').where({ id: ev.id }).del();
  await r2Borrar(ev.ruta);
  res.json({ ok: true });
});

// ---------- Facturación / Pagos ----------
app.get('/api/pagos', verificarToken, soloStaff, async (req, res) => {
  let q = db('pagos')
    .leftJoin('clientes', 'pagos.cliente_id', 'clientes.id')
    .select('pagos.*', db.raw("clientes.nombre || ' ' || clientes.apellido as cliente_nombre"))
    .orderBy('pagos.id', 'desc');
  if (req.query.estado) q = q.where('pagos.estado', req.query.estado);
  if (req.query.clienteId) q = q.where('pagos.cliente_id', req.query.clienteId);
  const rows = await q;
  res.json(rows.map((p) => ({ ...pagoOut(p), clienteNombre: p.cliente_nombre })));
});

app.post('/api/pagos', verificarToken, soloStaff, async (req, res) => {
  const { clienteId, ordenId, monto, metodo, fechaPago, vencimiento, detalle, confirmado } = req.body || {};
  if (!clienteId || !(monto > 0)) return res.status(400).json({ error: 'Cliente y monto requeridos' });
  const esConfirmado = !!confirmado;
  const [row] = await db('pagos').insert({
    cliente_id: clienteId, orden_id: ordenId || null, monto,
    monto_pagado: esConfirmado ? monto : 0,
    metodo: esConfirmado ? (metodo || 'efectivo') : null,
    fecha_pago: fechaPago || db.fn.now(), vencimiento: vencimiento || null,
    detalle: detalle?.trim() || null,
    estado: esConfirmado ? 'confirmado' : 'pendiente',
    registrado_por: 'staff',
  }).returning('*');
  res.status(201).json(pagoOut(row));
});

// Abono (parcial o total) sobre una factura pendiente
app.post('/api/pagos/:id/pagar', verificarToken, soloStaff, async (req, res) => {
  const { monto, metodo } = req.body || {};
  if (!(monto > 0)) return res.status(400).json({ error: 'Monto requerido' });
  const pago = await db('pagos').where({ id: req.params.id }).first();
  if (!pago) return res.status(404).json({ error: 'Pago no encontrado' });
  if (!['pendiente', 'rechazado'].includes(pago.estado))
    return res.status(409).json({ error: 'Solo se puede cobrar un pago pendiente o rechazado' });
  const saldo = Number(pago.monto) - Number(pago.monto_pagado);
  const abono = Math.min(Number(monto), Math.max(saldo, 0));
  const total = Number(pago.monto_pagado) + abono;
  const completo = total >= Number(pago.monto);
  const [row] = await db('pagos').where({ id: pago.id }).update({
    monto_pagado: total, metodo: metodo || 'efectivo',
    estado: completo ? 'confirmado' : 'pendiente', fecha_pago: db.fn.now(),
  }).returning('*');
  res.json(pagoOut(row));
});

app.post('/api/pagos/:id/revertir', verificarToken, soloStaff, async (req, res) => {
  const pago = await db('pagos').where({ id: req.params.id }).first();
  if (!pago) return res.status(404).json({ error: 'Pago no encontrado' });
  if (pago.estado !== 'confirmado') return res.status(409).json({ error: 'Solo se revierte un pago confirmado' });
  const [row] = await db('pagos').where({ id: pago.id }).update({
    estado: 'pendiente', monto_pagado: 0, metodo: null,
    comprobante_url: null, nro_comprobante: null, banco: null, remitente: null, monto_declarado: null,
  }).returning('*');
  res.json(pagoOut(row));
});

app.delete('/api/pagos/:id', verificarToken, soloStaff, async (req, res) => {
  const pago = await db('pagos').where({ id: req.params.id }).first();
  if (!pago) return res.status(404).json({ error: 'Pago no encontrado' });
  await db('pagos').where({ id: pago.id }).del();
  await r2Borrar(pago.comprobante_url);
  res.json({ ok: true });
});

// Confirmar/rechazar comprobante subido por el cliente
app.post('/api/pagos/:id/confirmar', verificarToken, soloStaff, async (req, res) => {
  const pago = await db('pagos').where({ id: req.params.id }).first();
  if (!pago) return res.status(404).json({ error: 'Pago no encontrado' });
  if (pago.estado !== 'en_revision') return res.status(409).json({ error: 'El pago no está en revisión' });
  const abono = Math.min(Number(pago.monto_declarado || pago.monto), Math.max(Number(pago.monto) - Number(pago.monto_pagado), 0));
  const total = Number(pago.monto_pagado) + abono;
  const completo = total >= Number(pago.monto);
  const [row] = await db('pagos').where({ id: pago.id }).update({
    estado: completo ? 'confirmado' : 'pendiente', monto_pagado: total,
    metodo: 'transferencia', fecha_pago: db.fn.now(),
  }).returning('*');
  res.json(pagoOut(row));
});

app.post('/api/pagos/:id/rechazar', verificarToken, soloStaff, async (req, res) => {
  const pago = await db('pagos').where({ id: req.params.id }).first();
  if (!pago) return res.status(404).json({ error: 'Pago no encontrado' });
  if (pago.estado !== 'en_revision') return res.status(409).json({ error: 'El pago no está en revisión' });
  const [row] = await db('pagos').where({ id: pago.id }).update({
    estado: 'rechazado', monto_declarado: null, registrado_por: 'staff',
  }).returning('*');
  res.json(pagoOut(row));
});

// URL firmada del comprobante (staff o cliente dueño)
app.get('/api/pagos/:id/comprobante', verificarToken, async (req, res) => {
  const pago = await db('pagos').where({ id: req.params.id }).first();
  if (!pago || !pago.comprobante_url) return res.status(404).json({ error: 'Sin comprobante' });
  if (req.usuario.rol === 'cliente' && Number(pago.cliente_id) !== Number(req.usuario.clienteId))
    return res.status(403).json({ error: 'No podés ver comprobantes de otros clientes' });
  const url = await r2UrlFirmada(pago.comprobante_url);
  if (!url) return res.status(503).json({ error: 'Almacenamiento no configurado' });
  res.json({ url });
});

// ---------- Config ----------
app.get('/api/config', verificarToken, soloStaff, async (_req, res) => {
  const rows = await db('config');
  res.json(Object.fromEntries(rows.map((r) => [r.clave, r.valor])));
});

app.put('/api/config', verificarToken, soloStaff, async (req, res) => {
  for (const [clave, valor] of Object.entries(req.body || {})) {
    await db('config').insert({ clave, valor: String(valor ?? '') })
      .onConflict('clave').merge({ valor: String(valor ?? '') });
  }
  res.json({ ok: true });
});

// ---------- Portal del CLIENTE ----------
app.get('/api/cliente/resumen', verificarToken, soloCliente, async (req, res) => {
  const clienteId = req.usuario.clienteId;
  const vehiculos = (await db('vehiculos').where({ cliente_id: clienteId })).map(vehiculoOut);
  const ordenes = await ordenesConJoin(
    db('ordenes').where('ordenes.cliente_id', clienteId).orderBy('ordenes.id', 'desc'));
  const activa = ordenes.find((o) => ACTIVAS.includes(o.estado)) || null;
  let presupuesto = null, seguimiento = [], evidencias = [];
  if (activa) {
    const p = await db('presupuestos').where({ orden_id: activa.id }).orderBy('id', 'desc').first();
    if (p) presupuesto = presupuestoOut(p, await db('presupuesto_items').where({ presupuesto_id: p.id }).orderBy('id'));
    seguimiento = (await db('orden_seguimiento').where({ orden_id: activa.id }).orderBy('id', 'desc')).map(seguimientoOut);
    evidencias = await Promise.all(
      (await db('evidencias').where({ orden_id: activa.id }).orderBy('id', 'desc'))
        .map(async (e) => evidenciaOut(e, await r2UrlFirmada(e.ruta))));
  }
  const pagos = (await db('pagos').where({ cliente_id: clienteId }).orderBy('id', 'desc')).map(pagoOut);
  const agendamientos = await agendamientosConJoin(
    db('agendamientos').where('agendamientos.cliente_id', clienteId)
      .orderBy('agendamientos.fecha_hora', 'desc').limit(20));
  res.json({ vehiculos, ordenes, ordenActiva: activa, presupuesto, seguimiento, evidencias, pagos, agendamientos });
});

// El cliente pide un turno con uno de sus vehículos
app.post('/api/cliente/agendamiento', verificarToken, soloCliente, async (req, res) => {
  const { vehiculoId, tallerId, fechaHora, motivo } = req.body || {};
  if (!vehiculoId || !fechaHora)
    return res.status(400).json({ error: 'Vehículo y fecha/hora requeridos' });
  const vehiculo = await db('vehiculos').where({ id: vehiculoId }).first();
  if (!vehiculo || Number(vehiculo.cliente_id) !== Number(req.usuario.clienteId))
    return res.status(404).json({ error: 'Vehículo no encontrado' });
  const [row] = await db('agendamientos').insert({
    cliente_id: req.usuario.clienteId, vehiculo_id: vehiculoId, taller_id: tallerId || null,
    fecha_hora: fechaHora, motivo: motivo?.trim() || null, creado_por: 'cliente',
  }).returning('*');
  res.status(201).json(agendamientoOut(row));
});

app.post('/api/cliente/agendamientos/:id/cancelar', verificarToken, soloCliente, async (req, res) => {
  const a = await db('agendamientos').where({ id: req.params.id }).first();
  if (!a || Number(a.cliente_id) !== Number(req.usuario.clienteId))
    return res.status(404).json({ error: 'Agendamiento no encontrado' });
  if (!['pendiente', 'confirmado'].includes(a.estado))
    return res.status(409).json({ error: 'No se puede cancelar este turno' });
  const [row] = await db('agendamientos').where({ id: a.id }).update({ estado: 'cancelado' }).returning('*');
  res.json(agendamientoOut(row));
});

// Evidencias de una orden propia (incluye historial)
app.get('/api/cliente/ordenes/:id/evidencias', verificarToken, soloCliente, async (req, res) => {
  const orden = await db('ordenes').where({ id: req.params.id }).first();
  if (!orden || Number(orden.cliente_id) !== Number(req.usuario.clienteId))
    return res.status(404).json({ error: 'Orden no encontrada' });
  const rows = await db('evidencias').where({ orden_id: orden.id }).orderBy('id', 'desc');
  res.json(await Promise.all(rows.map(async (e) => evidenciaOut(e, await r2UrlFirmada(e.ruta)))));
});

app.get('/api/cliente/ordenes/:id/seguimiento', verificarToken, soloCliente, async (req, res) => {
  const orden = await db('ordenes').where({ id: req.params.id }).first();
  if (!orden || Number(orden.cliente_id) !== Number(req.usuario.clienteId))
    return res.status(404).json({ error: 'Orden no encontrada' });
  const rows = await db('orden_seguimiento').where({ orden_id: orden.id }).orderBy('id', 'desc');
  res.json(rows.map(seguimientoOut));
});

// Cliente sube comprobante de transferencia → OCR → en_revision
app.post('/api/cliente/pago', verificarToken, soloCliente, upload.single('archivo'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Archivo requerido' });
  const datos = await leerComprobante(req.file.buffer, req.file.mimetype);
  const ruta = `comprobantes/${req.usuario.clienteId}/${Date.now()}.${(req.file.originalname.split('.').pop() || 'jpg').toLowerCase()}`;
  await r2Subir(ruta, req.file.buffer, req.file.mimetype);

  const pagoId = req.body?.pagoId ? Number(req.body.pagoId) : null;
  const comun = {
    comprobante_url: ruta, nro_comprobante: datos?.nro_comprobante || null,
    banco: datos?.banco || null, remitente: datos?.remitente || null,
    monto_declarado: datos?.monto || null, metodo: 'transferencia',
    estado: 'en_revision', registrado_por: 'cliente',
  };
  if (pagoId) {
    const pago = await db('pagos').where({ id: pagoId }).first();
    if (!pago || Number(pago.cliente_id) !== Number(req.usuario.clienteId))
      return res.status(404).json({ error: 'Pago no encontrado' });
    if (!['pendiente', 'rechazado'].includes(pago.estado))
      return res.status(409).json({ error: 'Ese pago ya está en revisión o confirmado' });
    const [row] = await db('pagos').where({ id: pago.id }).update(comun).returning('*');
    return res.json({ pago: pagoOut(row), datos });
  }
  const monto = datos?.monto || Number(req.body?.monto) || 0;
  const [row] = await db('pagos').insert({
    ...comun, cliente_id: req.usuario.clienteId, monto, fecha_pago: datos?.fecha || db.fn.now(),
    detalle: req.body?.detalle?.trim() || null,
  }).returning('*');
  res.status(201).json({ pago: pagoOut(row), datos });
});

// Consulta libre al asistente sobre su vehículo/orden (Gemini)
app.post('/api/cliente/consulta', verificarToken, soloCliente, async (req, res) => {
  const { pregunta } = req.body || {};
  if (!pregunta?.trim()) return res.status(400).json({ error: 'Pregunta requerida' });
  if (!genai) return res.status(503).json({ error: 'Asistente no configurado' });
  const cliente = await db('clientes').where({ id: req.usuario.clienteId }).first();
  const vehiculos = await db('vehiculos').where({ cliente_id: cliente.id });
  const ordenes = await db('ordenes').where({ cliente_id: cliente.id }).orderBy('id', 'desc').limit(5);
  const activa = ordenes.find((o) => ACTIVAS.includes(o.estado));
  let seguimiento = [];
  if (activa) seguimiento = await db('orden_seguimiento').where({ orden_id: activa.id }).orderBy('id', 'desc').limit(10);
  const contexto = {
    cliente: `${cliente.nombre} ${cliente.apellido}`,
    vehiculos: vehiculos.map((v) => `${v.marca} ${v.modelo} ${v.anio || ''} patente ${v.patente || 's/d'}`),
    ordenes: ordenes.map((o) => `#${o.id} ${o.estado} (${o.motivo || 'sin motivo'})`),
    ultimoSeguimiento: seguimiento.map((s) => `${s.estado}: ${s.nota || ''}`),
  };
  try {
    const r = await genai.models.generateContent({
      model: MODELO,
      contents: `Sos el asistente del taller de autos. Respondé en español, breve y claro, SOLO con los datos del contexto (no inventes precios ni fechas). Si preguntan algo fuera del contexto, decí que consulten al taller.
Contexto: ${JSON.stringify(contexto)}
Pregunta del cliente: ${pregunta.trim()}`,
    });
    res.json({ respuesta: r.text.trim() });
  } catch (e) {
    console.error('Gemini consulta:', e.message);
    res.status(502).json({ error: 'No se pudo procesar la consulta' });
  }
});

// ---------- Pantalla del MECÁNICO ----------
// Órdenes donde es mecánico directo o tiene trabajos asignados (él o su equipo)
app.get('/api/mecanico/ordenes', verificarToken, soloMecanico, async (req, res) => {
  const ordenes = await ordenesConJoin(
    db('ordenes')
      .where(function () {
        this.where('ordenes.mecanico_id', req.usuario.mecanicoId)
          .orWhereIn('ordenes.id',
            db('orden_trabajos').where({ mecanico_id: req.usuario.mecanicoId }).select('orden_id'))
          .orWhereIn('ordenes.id',
            db('orden_trabajos as t')
              .join('equipo_miembros as em', 'em.equipo_id', 't.equipo_id')
              .where('em.mecanico_id', req.usuario.mecanicoId).select('t.orden_id'));
      })
      .whereIn('ordenes.estado', ACTIVAS).orderBy('ordenes.id', 'desc'));
  res.json(ordenes);
});

// Sus trabajos asignados en órdenes activas
app.get('/api/mecanico/trabajos', verificarToken, soloMecanico, async (req, res) => {
  const rows = await db('orden_trabajos')
    .join('ordenes', 'orden_trabajos.orden_id', 'ordenes.id')
    .leftJoin('vehiculos', 'ordenes.vehiculo_id', 'vehiculos.id')
    .leftJoin('clientes', 'ordenes.cliente_id', 'clientes.id')
    .leftJoin('mecanicos', 'orden_trabajos.mecanico_id', 'mecanicos.id')
    .leftJoin('equipos', 'orden_trabajos.equipo_id', 'equipos.id')
    .where(function () {
      this.where('orden_trabajos.mecanico_id', req.usuario.mecanicoId)
        .orWhereIn('orden_trabajos.equipo_id',
          db('equipo_miembros').where({ mecanico_id: req.usuario.mecanicoId }).select('equipo_id'));
    })
    .whereIn('ordenes.estado', ACTIVAS)
    .select('orden_trabajos.*', 'ordenes.estado as orden_estado',
      db.raw("vehiculos.marca || ' ' || vehiculos.modelo as vehiculo_nombre"),
      'vehiculos.patente as vehiculo_patente',
      db.raw("clientes.nombre || ' ' || clientes.apellido as cliente_nombre"),
      db.raw("coalesce(mecanicos.nombre || ' ' || mecanicos.apellido, null) as mecanico_nombre"),
      'equipos.nombre as equipo_nombre')
    .orderBy('orden_trabajos.id', 'desc');
  const eventos = rows.length
    ? await db('trabajo_eventos')
        .leftJoin('mecanicos', 'trabajo_eventos.mecanico_id', 'mecanicos.id')
        .whereIn('trabajo_eventos.trabajo_id', rows.map((t) => t.id))
        .select('trabajo_eventos.*',
          db.raw("coalesce(mecanicos.nombre || ' ' || mecanicos.apellido, null) as mecanico_nombre"))
    : [];
  const porTrabajo = new Map();
  for (const ev of eventos) {
    const k = Number(ev.trabajo_id);
    porTrabajo.set(k, [...(porTrabajo.get(k) || []), ev]);
  }
  res.json(rows.map((t) => ({
    ...trabajoOut(t, resumirHoras(porTrabajo.get(Number(t.id)) || [])), ordenEstado: t.orden_estado,
    vehiculo: t.vehiculo_nombre ? { nombre: t.vehiculo_nombre, patente: t.vehiculo_patente } : null,
    cliente: t.cliente_nombre ? { nombre: t.cliente_nombre } : null,
  })));
});

// ---------- Frontend estático (misma URL que la API) ----------
// En producción el build del front (frontend/dist) se sirve desde este mismo
// servicio; en dev no existe la carpeta y se usa el dev-server de Vite.
const FRONT_DIST = path.resolve(__dirname, '../frontend/dist');
if (fs.existsSync(FRONT_DIST)) {
  app.use(express.static(FRONT_DIST));
  // fallback SPA: todo lo que no sea /api/* devuelve index.html
  app.get(/^\/(?!api).*/, (_req, res) => res.sendFile(path.join(FRONT_DIST, 'index.html')));
}

const PORT = process.env.PORT || 3800;
app.listen(PORT, () => console.log(`API taller-autos en :${PORT} (R2: ${s3 ? 'ok' : 'sin config'}, Gemini: ${genai ? 'ok' : 'sin config'})`));
