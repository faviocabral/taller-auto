import React, { useState, useEffect, useRef, Suspense } from 'react';
import { Sidebar } from '../components/Sidebar';
import { Navbar } from '../components/Navbar';
import { ClientesView } from './ClientesView';
import { VehiculosView } from './VehiculosView';
import { MecanicosView } from './MecanicosView';
import { OrdenesView } from './OrdenesView';
import { FacturacionView } from './FacturacionView';
import { AgendaView } from './AgendaView';
import { EquiposView } from './EquiposView';
import { TalleresView } from './TalleresView';

const ReportesView = React.lazy(() => import('./ReportesView').then((m) => ({ default: m.ReportesView })));

import {
  useStore, useCargando, cargarDatos,
  crearEn, actualizarEn, eliminarEn, moverOrden, pagarFactura, accionPago, actualizarItem,
} from '../store';
import { aviso } from '../utils/notify';

const TITULOS = {
  ordenes: 'Tablero de órdenes',
  agenda: 'Agenda de turnos',
  clientes: 'Clientes',
  vehiculos: 'Vehículos',
  mecanicos: 'Mecánicos',
  equipos: 'Equipos de mecánicos',
  talleres: 'Sucursales',
  facturacion: 'Facturación',
  reportes: 'Reportes',
};

// Breakpoint del menú lateral (mismo que AdminLTE): <992px el sidebar es
// overlay con backdrop y se cierra solo; ≥992px empuja el contenido.
const BREAKPOINT = 992;

export default function Dashboard({ usuario, onLogout }) {
  const esMobileRef = useRef(window.innerWidth < BREAKPOINT);
  const [esMobile, setEsMobile] = useState(esMobileRef.current);
  const [isSidebarOpen, setIsSidebarOpen] = useState(!esMobileRef.current);
  const [currentView, setCurrentView] = useState('ordenes');
  const cargando = useCargando();

  const clientes = useStore((s) => s.clientes);
  const vehiculos = useStore((s) => s.vehiculos);
  const mecanicos = useStore((s) => s.mecanicos);
  const ordenes = useStore((s) => s.ordenes);
  const pagos = useStore((s) => s.pagos);
  const talleres = useStore((s) => s.talleres);
  const equipos = useStore((s) => s.equipos);
  const agendamientos = useStore((s) => s.agendamientos);

  useEffect(() => {
    const recargar = () => cargarDatos().catch(() => {});
    recargar();
    window.addEventListener('taller:reload', recargar);
    return () => window.removeEventListener('taller:reload', recargar);
  }, []);

  // Solo al cruzar el breakpoint: cerrar al achicar, abrir al agrandar.
  // (Comparar en cada resize evita que el sidebar se cierre solo cuando
  //  el browser mobile dispara resize al scrollear por la barra de URL)
  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth < BREAKPOINT;
      if (mobile !== esMobileRef.current) {
        esMobileRef.current = mobile;
        setEsMobile(mobile);
        setIsSidebarOpen(!mobile);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const renderComponentView = () => {
    switch (currentView) {
      case 'agenda':
        return <AgendaView agendamientos={agendamientos} clientes={clientes} vehiculos={vehiculos} talleres={talleres} mecanicos={mecanicos} />;
      case 'clientes':
        return <ClientesView clientes={clientes} />;
      case 'vehiculos':
        return <VehiculosView vehiculos={vehiculos} clientes={clientes} />;
      case 'mecanicos':
        return <MecanicosView mecanicos={mecanicos} talleres={talleres} />;
      case 'equipos':
        return <EquiposView equipos={equipos} mecanicos={mecanicos} talleres={talleres} />;
      case 'talleres':
        return <TalleresView talleres={talleres} />;
      case 'facturacion':
        return <FacturacionView pagos={pagos} clientes={clientes} ordenes={ordenes} />;
      case 'reportes':
        return (
          <Suspense fallback={<div className="text-center py-5"><div className="spinner-border text-primary" /></div>}>
            <ReportesView clientes={clientes} vehiculos={vehiculos} mecanicos={mecanicos} ordenes={ordenes} pagos={pagos} />
          </Suspense>
        );
      case 'ordenes':
      default:
        return <OrdenesView ordenes={ordenes} clientes={clientes} vehiculos={vehiculos} mecanicos={mecanicos} talleres={talleres} equipos={equipos} />;
    }
  };

  return (
    <div className="d-flex flex-column vh-100">
      <Navbar onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)} usuario={usuario} onLogout={onLogout} />
      <div className="d-flex flex-grow-1" style={{ minHeight: 0 }}>
        <Sidebar
          isSidebarOpen={isSidebarOpen}
          currentView={currentView}
          onViewChange={(v) => { setCurrentView(v); if (esMobileRef.current) setIsSidebarOpen(false); }}
          onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
        />
        {/* Backdrop en mobile: tocar fuera del menú lo cierra */}
        {isSidebarOpen && esMobile && (
          <div
            className="position-fixed top-0 start-0 w-100 h-100 bg-dark bg-opacity-50"
            style={{ zIndex: 1037 }}
            onClick={() => setIsSidebarOpen(false)}
          />
        )}
        <main
          className="flex-grow-1 overflow-auto bg-light"
          style={{
            marginLeft: isSidebarOpen && !esMobile ? '250px' : '0',
            transition: 'margin-left 0.3s ease-in-out',
          }}
        >
          <div className="container-fluid p-4">
            <div className="d-flex justify-content-between align-items-center mb-4">
              <h4 className="mb-0 fw-bold">{TITULOS[currentView] || ''}</h4>
              {cargando && <div className="spinner-border spinner-border-sm text-primary" role="status" />}
            </div>
            {renderComponentView()}
          </div>
        </main>
      </div>
    </div>
  );
}
