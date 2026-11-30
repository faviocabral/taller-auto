import React from 'react';

export const Sidebar = ({ isSidebarOpen, currentView, onViewChange, onToggleSidebar }) => {

  const menuItems = [
    { id: 'ordenes', label: 'Tablero', icon: 'bi-kanban' },
    { id: 'agenda', label: 'Agenda', icon: 'bi-calendar-check' },
    { id: 'clientes', label: 'Clientes', icon: 'bi-people' },
    { id: 'vehiculos', label: 'Vehículos', icon: 'bi-car-front' },
    { id: 'mecanicos', label: 'Mecánicos', icon: 'bi-person-gear' },
    { id: 'equipos', label: 'Equipos', icon: 'bi-diagram-3' },
    { id: 'talleres', label: 'Sucursales', icon: 'bi-shop' },
    { id: 'facturacion', label: 'Facturación', icon: 'bi-receipt' },
    { id: 'reportes', label: 'Reportes', icon: 'bi-bar-chart' },
  ];

  return (
    <aside
      className="app-sidebar bg-white shadow border-end"
      data-bs-theme="light"
      style={{
        position: 'fixed', top: 0, bottom: 0, left: 0,
        width: isSidebarOpen ? '250px' : '0px',
        overflowX: 'hidden', transition: 'width 0.3s ease-in-out', zIndex: 1038
      }}
    >
      <div className="sidebar-brand border-bottom py-3 text-center text-dark">
        <span className="brand-text fw-bold"
          onClick={onToggleSidebar}
          style={{ cursor: 'pointer' }}>
          <i className="bi bi-wrench-adjustable text-primary me-1"></i> Taller de Autos
        </span>
      </div>
      <div className="sidebar-wrapper p-3" style={{ width: '250px' }}>
        <nav className="mt-2">
          <ul className="nav nav-pills nav-sidebar flex-column list-unstyled">
            {menuItems.map((item) => {
              const isActive = currentView === item.id;
              return (
                <li key={item.id} className="nav-item mb-2">
                  <button
                    onClick={() => onViewChange(item.id)}
                    className={`nav-link text-start w-100 border-0 d-flex align-items-center py-2 px-3 ${isActive ? 'active bg-primary text-white fw-bold' : 'bg-transparent text-dark opacity-75'}`}
                  >
                    <i className={`bi ${item.icon} me-3 fs-5`}></i>
                    <span>{item.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </aside>
  );
};
