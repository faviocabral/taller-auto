import React, { useState } from 'react';
import { apiFetch, setToken } from '../api';

export default function Login({ onLogin, sesionExpirada }) {
    const [usuario, setUsuario] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [cargando, setCargando] = useState(false);

    const handleLogin = async (e) => {
        e.preventDefault();
        setError('');
        setCargando(true);
        try {
            const data = await apiFetch('/api/login', {
                method: 'POST',
                body: JSON.stringify({ usuario: usuario.trim(), password }),
            });
            setToken(data.token);
            onLogin({ token: data.token, usuario: data.usuario, nombre: data.nombre, rol: data.rol });
        } catch (err) {
            setError(err.message || 'No se pudo conectar con el servidor.');
        } finally {
            setCargando(false);
        }
    };

    return (
        <div className="login-page bg-light-subtle d-flex align-items-center justify-content-center min-vh-screen">
            <div className="login-box" style={{ width: '360px' }}>

                <div className="login-logo text-center mb-3">
                    <a href="#" className="text-decoration-none text-dark fs-2">
                        <i className="bi bi-wrench-adjustable text-primary me-2"></i>
                        Taller de Autos
                    </a>
                </div>

                <div className="card shadow-sm border border-light-subtle rounded">
                    <div className="card-body login-card-body p-4">
                        <p className="login-box-msg text-center text-secondary small mb-4">
                            <b>INICIAR SESIÓN</b>
                        </p>

                        {sesionExpirada && (
                            <div className="alert alert-warning py-2 small" role="alert">
                                <i className="bi bi-clock-history me-1"></i> Tu sesión expiró. Ingresá nuevamente.
                            </div>
                        )}

                        {error && (
                            <div className="alert alert-danger py-2 small" role="alert">
                                <i className="bi bi-exclamation-triangle me-1"></i> {error}
                            </div>
                        )}

                        <form onSubmit={handleLogin}>
                            <div className="input-group mb-3">
                                <input
                                    type="text"
                                    className="form-control"
                                    placeholder="Usuario"
                                    value={usuario}
                                    onChange={(e) => setUsuario(e.target.value)}
                                    required
                                />
                                <span className="input-group-text bg-white text-secondary border-start-0">
                                    <i className="bi bi-person-fill"></i>
                                </span>
                            </div>

                            <div className="input-group mb-4">
                                <input
                                    type="password"
                                    className="form-control"
                                    placeholder="Contraseña"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    required
                                />
                                <span className="input-group-text bg-white text-secondary border-start-0">
                                    <i className="bi bi-lock-fill"></i>
                                </span>
                            </div>

                            <button type="submit" className="btn btn-primary w-100 fw-semibold" disabled={cargando}>
                                {cargando ? 'Ingresando...' : 'Ingresar'}
                            </button>
                        </form>
                    </div>
                </div>
            </div>
        </div>
    );
}
