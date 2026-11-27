import React, { useState, useEffect, Suspense } from 'react';
import { Sidebar } from '../components/Sidebar';
import { Navbar } from '../components/Navbar';
import { ClientesView } from './ClientesView';
import { VehiculosView } from './VehiculosView';
import { MecanicosView } from './MecanicosView';
import { OrdenesView } from './OrdenesView';
import { FacturacionView } from './FacturacionView';

const ReportesView = React.lazy(() => import('./ReportesView').then((m) => ({ default: m.ReportesView })));

import {
  useStore, useCargando, cargarDatos,
  crearEn, actualizarEn, eliminarEn, moverOrden, pagarFactura, accionPago, actualizarItem,
} from '../store';
import { aviso } from '../utils/notify';

const TITULOS = {
  ordenes: 'Tablero de órdenes',
  clientes: 'Clientes',
  vehiculos: 'Vehículos',
  mecanicos: 'Mecánicos',
  facturacion: 'Facturación',
  reportes: 'Reportes',
};

export default function Dashboard({ usuario, onLogout }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [currentView, setCurrentView] = useState('ordenes');
  const cargando = useCargando();

  const clientes = useStore((s) => s.clientes);
  const vehiculos = useStore((s) => s.vehiculos);
  const mecanicos = useStore((s) => s.mecanicos);
  const ordenes = useStore((s) => s.ordenes);
  const pagos = useStore((s) => s.pagos);

  useEffect(() => {
    const recargar = () => cargarDatos().catch(() => {});
    recargar();
    window.addEventListener('taller:reload', recargar);
    return () => window.removeEventListener('taller:reload', recargar);
  }, []);

  useEffect(() => {
    const handleResize = () => setIsSidebarOpen(window.innerWidth >= 768);
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const renderComponentView = () => {
    switch (currentView) {
      case 'clientes':
        return <ClientesView clientes={clientes} />;
      case 'vehiculos':
        return <VehiculosView vehiculos={vehiculos} clientes={clientes} />;
      case 'mecanicos':
        return <MecanicosView mecanicos={mecanicos} />;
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
        return <OrdenesView ordenes={ordenes} clientes={clientes} vehiculos={vehiculos} mecanicos={mecanicos} />;
    }
  };

  return (
    <div className="d-flex flex-column vh-100">
      <Navbar onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)} usuario={usuario} onLogout={onLogout} />
      <div className="d-flex flex-grow-1" style={{ minHeight: 0 }}>
        <Sidebar
          isSidebarOpen={isSidebarOpen}
          currentView={currentView}
          onViewChange={setCurrentView}
          onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
        />
        <main
          className="flex-grow-1 overflow-auto bg-light"
          style={{
            marginLeft: isSidebarOpen ? '250px' : '0',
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
