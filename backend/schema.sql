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

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'fk_usuario_cliente') then
    alter table usuarios add constraint fk_usuario_cliente
      foreign key (cliente_id) references clientes(id) on delete cascade;
  end if;
end $$;

create table if not exists mecanicos (
  id bigint generated always as identity primary key,
  nombre text not null,
  apellido text not null,
  telefono text,
  especialidad text,
  activo boolean not null default true
);

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'fk_usuario_mecanico') then
    alter table usuarios add constraint fk_usuario_mecanico
      foreign key (mecanico_id) references mecanicos(id) on delete cascade;
  end if;
end $$;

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
create unique index if not exists usuarios_mecanico_unico
  on usuarios(mecanico_id) where mecanico_id is not null;

-- =====================================================
-- Sucursales (talleres)
-- =====================================================
create table if not exists talleres (
  id bigint generated always as identity primary key,
  nombre text not null,
  direccion text,
  telefono text,
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

-- Mecánicos, staff y órdenes pertenecen (opcionalmente) a una sucursal
alter table mecanicos add column if not exists taller_id bigint
  references talleres(id) on delete set null;
alter table usuarios add column if not exists taller_id bigint
  references talleres(id) on delete set null;
alter table ordenes add column if not exists taller_id bigint
  references talleres(id) on delete set null;
alter table pagos add column if not exists taller_id bigint
  references talleres(id) on delete set null;

-- =====================================================
-- Equipos de mecánicos (grupo con su jefe de mecánicos)
-- =====================================================
create table if not exists equipos (
  id bigint generated always as identity primary key,
  taller_id bigint references talleres(id) on delete set null,
  nombre text not null,
  jefe_id bigint references mecanicos(id) on delete set null,  -- jefe del equipo
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

-- Un mecánico puede estar en varios equipos (p. ej. refuerzo)
create table if not exists equipo_miembros (
  equipo_id bigint not null references equipos(id) on delete cascade,
  mecanico_id bigint not null references mecanicos(id) on delete cascade,
  creado_en timestamptz not null default now(),
  primary key (equipo_id, mecanico_id)
);

-- =====================================================
-- Agendamientos: el cliente agenda un turno con su vehículo
-- =====================================================
create table if not exists agendamientos (
  id bigint generated always as identity primary key,
  cliente_id bigint not null references clientes(id) on delete cascade,
  vehiculo_id bigint not null references vehiculos(id) on delete cascade,
  taller_id bigint references talleres(id) on delete set null,
  fecha_hora timestamptz not null,
  motivo text,
  estado text not null default 'pendiente',
  -- pendiente | confirmado | cancelado | completado | ausente
  nota text,
  orden_id bigint references ordenes(id) on delete set null,   -- orden generada al recepcionar
  creado_por text not null default 'cliente',                  -- cliente | staff
  creado_en timestamptz not null default now()
);

-- Trazabilidad inversa: la orden sabe de qué turno vino
alter table ordenes add column if not exists agendamiento_id bigint
  references agendamientos(id) on delete set null;

-- =====================================================
-- Historial de propietarios: un vehículo puede cambiar de cliente
-- (el propietario actual sigue siendo vehiculos.cliente_id;
--  aquí queda el registro completo de transferencias)
-- =====================================================
create table if not exists vehiculo_propietarios (
  id bigint generated always as identity primary key,
  vehiculo_id bigint not null references vehiculos(id) on delete cascade,
  cliente_id bigint not null references clientes(id) on delete cascade,
  desde timestamptz not null default now(),
  hasta timestamptz,                          -- null = propietario actual
  nota text,
  creado_en timestamptz not null default now()
);

-- Un solo propietario vigente por vehículo
create unique index if not exists vehiculo_propietario_actual
  on vehiculo_propietarios(vehiculo_id) where hasta is null;

-- =====================================================
-- Trabajos de una orden: cada tarea asignada a un mecánico
-- o equipo, con su propio ciclo pendiente → en_curso ⇄ pausado → terminado
-- =====================================================
create table if not exists orden_trabajos (
  id bigint generated always as identity primary key,
  orden_id bigint not null references ordenes(id) on delete cascade,
  mecanico_id bigint references mecanicos(id) on delete set null,   -- asignado a
  equipo_id bigint references equipos(id) on delete set null,
  descripcion text not null,
  estado text not null default 'pendiente',
  -- pendiente | en_curso | pausado | terminado
  orden smallint not null default 0,            -- posición en la lista de la orden
  iniciado_en timestamptz,
  terminado_en timestamptz,
  creado_en timestamptz not null default now()
);

-- Reloj de trabajo: cada inicio / pausa / reanudación / fin queda asentado
-- (el tiempo efectivo se calcula sumando tramos inicio→pausa/fin)
create table if not exists trabajo_eventos (
  id bigint generated always as identity primary key,
  trabajo_id bigint not null references orden_trabajos(id) on delete cascade,
  mecanico_id bigint references mecanicos(id) on delete set null,
  evento text not null,                         -- inicio | pausa | reanudar | fin
  nota text,
  creado_en timestamptz not null default now()
);

-- Las evidencias pueden colgar de un trabajo puntual, no solo de la orden
alter table evidencias add column if not exists trabajo_id bigint
  references orden_trabajos(id) on delete set null;

-- =====================================================
-- Mano de obra → presupuesto → factura
-- =====================================================
-- Tarifa por hora: el mecánico tiene su default; el trabajo puede overridearla
alter table mecanicos add column if not exists valor_hora numeric(12,0);
alter table orden_trabajos add column if not exists valor_hora numeric(12,0);

-- Tempario: horas LTS que carga el jefe de taller por trabajo — es lo que se
-- factura (distinto de las horas reales cronometradas por el mecánico)
alter table orden_trabajos add column if not exists horas_lts numeric(6,2);

-- Los ítems de mano de obra importados desde los trabajos quedan marcados
-- (evita doble importación y da trazabilidad de qué horas se cobraron)
alter table presupuesto_items add column if not exists trabajo_id bigint
  references orden_trabajos(id) on delete set null;
alter table presupuesto_items add column if not exists mecanico_id bigint
  references mecanicos(id) on delete set null;
-- tipos de ítem: mano_obra | repuesto | insumo | otro

-- La factura (pago) puede generarse desde un presupuesto y queda vinculada
alter table pagos add column if not exists presupuesto_id bigint
  references presupuestos(id) on delete set null;

-- =====================================================
-- Vista: historial de servicios por vehículo
-- =====================================================
create or replace view v_historial_vehiculo as
select
  o.id as orden_id,
  o.vehiculo_id,
  v.patente,
  v.marca,
  v.modelo,
  o.cliente_id,
  c.nombre || ' ' || c.apellido as cliente_nombre,
  o.mecanico_id,
  m.nombre || ' ' || m.apellido as mecanico_nombre,
  o.taller_id,
  t.nombre as taller_nombre,
  o.estado,
  o.motivo,
  o.km_ingreso,
  o.fecha_recepcion,
  o.fecha_entrega,
  (select coalesce(sum(i.cantidad * i.precio_unit), 0)
     from presupuestos p
     join presupuesto_items i on i.presupuesto_id = p.id
    where p.orden_id = o.id and p.estado = 'aprobado') as total_aprobado
from ordenes o
join vehiculos v on v.id = o.vehiculo_id
join clientes c on c.id = o.cliente_id
left join mecanicos m on m.id = o.mecanico_id
left join talleres t on t.id = o.taller_id;

create index if not exists idx_ordenes_taller on ordenes(taller_id);
create index if not exists idx_mecanicos_taller on mecanicos(taller_id);
create index if not exists idx_equipo_miembros_mecanico on equipo_miembros(mecanico_id);
create index if not exists idx_agendamientos_cliente on agendamientos(cliente_id);
create index if not exists idx_agendamientos_vehiculo on agendamientos(vehiculo_id);
create index if not exists idx_agendamientos_fecha on agendamientos(fecha_hora);
create index if not exists idx_propietarios_vehiculo on vehiculo_propietarios(vehiculo_id);
create index if not exists idx_propietarios_cliente on vehiculo_propietarios(cliente_id);
create index if not exists idx_trabajos_orden on orden_trabajos(orden_id);
create index if not exists idx_trabajos_mecanico on orden_trabajos(mecanico_id);
create index if not exists idx_trabajo_eventos_trabajo on trabajo_eventos(trabajo_id);
