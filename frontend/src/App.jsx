import React, { useEffect, useState } from 'react';
import Login from './views/Login';
import Dashboard from './views/Dashboard';
import ClienteView from './views/ClienteView';
import MecanicoView from './views/MecanicoView';
import { setToken, setOnSesionExpirada } from './api';

function App() {
  const [usuario, setUsuario] = useState(() => {
    try { return JSON.parse(localStorage.getItem('usuario')); } catch { return null; }
  });
  const [sesionExpirada, setSesionExpirada] = useState(false);

  // Cualquier 401 → cerrar sesión y volver al login
  useEffect(() => {
    setOnSesionExpirada(() => {
      localStorage.removeItem('usuario');
      setToken(null);
      setUsuario(null);
      setSesionExpirada(true);
    });
    return () => setOnSesionExpirada(null);
  }, []);

  // Restaurar token guardado al abrir
  useEffect(() => {
    if (usuario?.token) setToken(usuario.token);
  }, []);

  const handleLogin = (data) => {
    localStorage.setItem('usuario', JSON.stringify(data));
    setSesionExpirada(false);
    setUsuario(data);
  };

  const handleLogout = () => {
    localStorage.removeItem('usuario');
    setToken(null);
    setUsuario(null);
  };

  if (!usuario) return <Login onLogin={handleLogin} sesionExpirada={sesionExpirada} />;
  if (usuario.rol === 'cliente') return <ClienteView usuario={usuario} onLogout={handleLogout} />;
  if (usuario.rol === 'mecanico') return <MecanicoView usuario={usuario} onLogout={handleLogout} />;
  return <Dashboard usuario={usuario} onLogout={handleLogout} />;
}

export default App;
