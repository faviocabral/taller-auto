# Taller de Autos

Sistema de gestión para taller mecánico: órdenes de trabajo con tablero kanban, presupuestos con aprobación del cliente, evidencias fotográficas, facturación con pagos parciales, portal del cliente y pantalla del mecánico.

## Estructura

- `backend/` — API Express + knex (PostgreSQL/Supabase) + Cloudflare R2 (evidencias) + Gemini (OCR y consultas)
- `frontend/` — React 19 + Vite + AdminLTE/Bootstrap + PivotTable.js (reportes)

## Roles

| Rol | Acceso |
|---|---|
| `staff` | Panel completo: tablero, clientes, vehículos, mecánicos, facturación, reportes |
| `mecanico` | Pantalla de trabajos asignados: iniciar/pausar/terminar, subir evidencias, notas |
| `cliente` | Portal: estado de su orden, aprobar presupuesto, evidencias, historial, pagos, consulta IA |

## Setup

```bash
# 1. Base de datos: ejecutar backend/schema.sql en Supabase (SQL Editor)

# 2. Backend
cd backend
cp .env.example .env   # completar DB_*, JWT_SECRET, R2_*, GEMINI_API_KEY
npm install
npm run seed           # crea admin/admin123
npm start              # :3800

# 3. Frontend
cd frontend
cp .env.example .env   # VITE_API_URL=http://localhost:3800
npm install
npm run dev
```

## Cloudflare R2

Bucket **privado** para evidencias y comprobantes (se sirven con URLs firmadas de 1h).
Configurar en `backend/.env`: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`.

## Deploy (Render)

Un solo **Web Service** sirve API + frontend compilado (mismo esquema que escuela-futbol):

- Root Directory: `backend`
- Build Command: `npm install && cd ../frontend && npm install && npm run build`
- Start Command: `npm start`
- El backend sirve `frontend/dist` con fallback SPA — todas las rutas que no son `/api/*` devuelven `index.html`, así que `VITE_API_URL` queda vacío (mismo origen)

Alternativa con dos servicios: frontend como Static Site (`frontend/`, publish `dist`, env `VITE_API_URL=https://<backend>`).
