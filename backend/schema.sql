-- =====================================================
-- Taller de Autos — schema completo (idempotente)
-- Supabase → SQL Editor → pegar y ejecutar
-- =====================================================

create table if not exists usuarios (
  id bigint generated always as identity primary key,
  usuario text not null unique,
  password_hash text not null,
  nombre text,
  rol text not null default 'staff',          -- staff | mecanico | cliente
  cliente_id bigint,                          -- portal del cliente
  mecanico_id bigint,                         -- pantalla del mecánico
  creado_en timestamptz not null default now()
);

create table if not exists clientes (
  id bigint generated always as identity primary key,
  nombre text not null,
  apellido text not null,
  documento text,
  telefono text,
  email text,
  direccion text,
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

alter table usuarios add constraint fk_usuario_cliente
  foreign key (cliente_id) references clientes(id) on delete cascade;

create table if not exists mecanicos (
  id bigint generated always as identity primary key,
  nombre text not null,
  apellido text not null,
  telefono text,
  especialidad text,
  activo boolean not null default true
);

create table if not exists vehiculos (
  id bigint generated always as identity primary key,
  cliente_id bigint not null references clientes(id) on delete cascade,
  marca text not null,
  modelo text not null,
  anio smallint,
  patente text,
  color text,
  chasis text,
  km integer,
  foto_url text,
  creado_en timestamptz not null default now()
);

-- Orden de trabajo: el ciclo de vida completo de un ingreso al taller
create table if not exists ordenes (
  id bigint generated always as identity primary key,
  vehiculo_id bigint not null references vehiculos(id) on delete cascade,
  cliente_id bigint not null references clientes(id) on delete cascade,
  mecanico_id bigint references mecanicos(id) on delete set null,
  estado text not null default 'recepcion',
  -- recepcion | presupuesto | aprobado | en_trabajo | pausado | terminado | entregado | cancelado
  motivo text,                    -- motivo de ingreso / diagnóstico inicial
  km_ingreso integer,
  prioridad text not null default 'normal',   -- baja | normal | alta | urgente
  observaciones text,
  fecha_recepcion timestamptz not null default now(),
  fecha_entrega timestamptz,
  creado_en timestamptz not null default now()
);

-- Timeline visible para el cliente: cada cambio de estado o nota del taller
create table if not exists orden_seguimiento (
  id bigint generated always as identity primary key,
  orden_id bigint not null references ordenes(id) on delete cascade,
  estado text not null,
  nota text,
  creado_por text not null default 'staff',   -- staff | mecanico | cliente
  creado_en timestamptz not null default now()
);

create table if not exists presupuestos (
  id bigint generated always as identity primary key,
  orden_id bigint not null references ordenes(id) on delete cascade,
  estado text not null default 'borrador',    -- borrador | enviado | aprobado | rechazado
  nota text,
  creado_en timestamptz not null default now(),
  respondido_en timestamptz
);

create table if not exists presupuesto_items (
  id bigint generated always as identity primary key,
  presupuesto_id bigint not null references presupuestos(id) on delete cascade,
  descripcion text not null,
  tipo text not null default 'mano_obra',     -- mano_obra | repuesto | otro
  cantidad numeric(10,2) not null default 1,
  precio_unit numeric(12,0) not null default 0
);

-- Fotos/videos: recepción (cómo vino), trabajo, entrega. Archivos en R2.
create table if not exists evidencias (
  id bigint generated always as identity primary key,
  orden_id bigint not null references ordenes(id) on delete cascade,
  tipo text not null default 'trabajo',       -- recepcion | trabajo | entrega
  ruta text not null,                         -- key del objeto en R2
  descripcion text,
  subido_por text not null default 'staff',
  creado_en timestamptz not null default now()
);

-- Facturación / pagos (mismo modelo que escuela-futbol: parciales incluidos)
create table if not exists pagos (
  id bigint generated always as identity primary key,
  cliente_id bigint not null references clientes(id) on delete cascade,
  orden_id bigint references ordenes(id) on delete set null,
  monto numeric(12,0) not null default 0,     -- total a cobrar
  monto_pagado numeric(12,0) not null default 0,  -- abonos acumulados
  monto_declarado numeric(12,0),              -- lo que afirma el comprobante
  metodo text,
  fecha_pago date not null default current_date,
  vencimiento date,
  estado text not null default 'pendiente',   -- pendiente | en_revision | confirmado | rechazado
  registrado_por text not null default 'staff',
  comprobante_url text,
  nro_comprobante text,
  banco text,
  remitente text,
  detalle text,
  creado_en timestamptz not null default now()
);

create table if not exists config (
  clave text primary key,
  valor text not null
);

create index if not exists idx_ordenes_cliente on ordenes(cliente_id);
create index if not exists idx_ordenes_vehiculo on ordenes(vehiculo_id);
create index if not exists idx_ordenes_estado on ordenes(estado);
create index if not exists idx_seguimiento_orden on orden_seguimiento(orden_id);
create index if not exists idx_evidencias_orden on evidencias(orden_id);
create index if not exists idx_pagos_cliente on pagos(cliente_id);
create unique index if not exists usuarios_cliente_unico
  on usuarios(cliente_id) where cliente_id is not null;
