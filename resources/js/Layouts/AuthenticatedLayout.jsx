import Dropdown from '@/Components/Dropdown';
import { Link, usePage } from '@inertiajs/react';
import { useState, useEffect } from 'react';
import { sucursalLabel as nombreDeSucursal } from '@/lib/whatsapp';

export default function AuthenticatedLayout({ header, children }) {
    const user = usePage().props.auth.user;
    const isAdmin = user.role === 'admin';
    const sucursalLabel = user.role === 'vendedor' ? nombreDeSucursal(user.sucursal) : null;
    const [sidebarOpen, setSidebarOpen] = useState(false);
    useEffect(() => {
        const previous = document.body.getAttribute('data-admin-panel');
        document.body.setAttribute('data-admin-panel', '');
        return () => {
            if (previous === null) document.body.removeAttribute('data-admin-panel');
            else document.body.setAttribute('data-admin-panel', previous);
        };
    }, []);
    const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
        // Obtener el estado guardado del localStorage
        if (typeof window !== 'undefined') {
            const saved = localStorage.getItem('sidebarCollapsed');
            return saved === 'true';
        }
        return false;
    });

    // Con el menú móvil abierto (ocupa toda la pantalla) la página de atrás no debe scrollear.
    useEffect(() => {
        if (!sidebarOpen) return undefined;
        const original = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = original;
        };
    }, [sidebarOpen]);

    // Guardar el estado en localStorage cuando cambie
    useEffect(() => {
        localStorage.setItem('sidebarCollapsed', sidebarCollapsed);
    }, [sidebarCollapsed]);

    const navigation = [
        { name: 'Dashboard', href: 'dashboard', current: 'dashboard', icon: (
            <svg className={`h-5 w-5 flex-shrink-0 ${!sidebarCollapsed ? 'mr-3' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
            </svg>
        )},
        ...(isAdmin ? [{ name: 'Categorías', href: 'categorias.index', current: 'categorias.*', icon: (
            <svg className={`h-5 w-5 flex-shrink-0 ${!sidebarCollapsed ? 'mr-3' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
            </svg>
        )}] : []),
        ...(isAdmin ? [{ name: 'Productos', href: 'productos.index', current: 'productos.*', icon: (
            <svg className={`h-5 w-5 flex-shrink-0 ${!sidebarCollapsed ? 'mr-3' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
            </svg>
        )}] : []),
        ...(isAdmin ? [{ name: 'Combos', href: 'combos.index', current: 'combos.*', icon: (
            <svg className={`h-5 w-5 flex-shrink-0 ${!sidebarCollapsed ? 'mr-3' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12V8H4v4m16 0v8H4v-8m16 0h-2.5m-13.5 0H4M12 3v5m0 0L9.5 5.5M12 8l2.5-2.5" />
            </svg>
        )}] : []),
        { name: 'Precios', href: 'precios.index', current: 'precios.*', icon: (
            <svg className={`h-5 w-5 flex-shrink-0 ${!sidebarCollapsed ? 'mr-3' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
        )},
        ...(isAdmin ? [{ name: 'Ofertas', href: 'ofertas.index', current: 'ofertas.*', icon: (
            <svg className={`h-5 w-5 flex-shrink-0 ${!sidebarCollapsed ? 'mr-3' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
            </svg>
        )}] : []),
        ...(isAdmin ? [{ name: 'Códigos de Descuento', href: 'codigos-descuento.index', current: 'codigos-descuento.*', icon: (
            <svg className={`h-5 w-5 flex-shrink-0 ${!sidebarCollapsed ? 'mr-3' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
        )}] : []),
        ...(isAdmin ? [{ name: 'Add-ons', href: 'addons.index', current: 'addons.*', icon: (
            <svg className={`h-5 w-5 flex-shrink-0 ${!sidebarCollapsed ? 'mr-3' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-10V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-10V4" />
            </svg>
        )}] : []),
        ...(isAdmin ? [{ name: 'Planes de Pago', href: 'planes-pago.index', current: 'planes-pago.*', icon: (
            <svg className={`h-5 w-5 flex-shrink-0 ${!sidebarCollapsed ? 'mr-3' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h18M7 15h1m4 0h1m-7 4h12a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
            </svg>
        )}] : []),
        { name: 'Documentación', href: 'documentos.index', current: 'documentos.*', icon: (
            <svg className={`h-5 w-5 flex-shrink-0 ${!sidebarCollapsed ? 'mr-3' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.746 0 3.332.477 4.5 1.253v13C19.832 18.477 18.246 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
            </svg>
        )},
        { name: 'Reseñas', href: 'resenas.index', current: 'resenas.*', icon: (
            <svg className={`h-5 w-5 flex-shrink-0 ${!sidebarCollapsed ? 'mr-3' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
            </svg>
        )},
        { name: 'Pedidos', href: 'pedidos.index', current: 'pedidos.*', icon: (
            <svg className={`h-5 w-5 flex-shrink-0 ${!sidebarCollapsed ? 'mr-3' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 14l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
        )},
        ...(isAdmin ? [{ name: 'Métricas', href: 'metricas.index', current: 'metricas.*', icon: (
            <svg className={`h-5 w-5 flex-shrink-0 ${!sidebarCollapsed ? 'mr-3' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
            </svg>
        )}] : []),
        ...(isAdmin ? [{ name: 'Usuarios', href: 'usuarios.index', current: 'usuarios.*', icon: (
            <svg className={`h-5 w-5 flex-shrink-0 ${!sidebarCollapsed ? 'mr-3' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a4 4 0 00-3-3.87M9 20H4v-2a4 4 0 013-3.87m6-5.13a4 4 0 11-8 0 4 4 0 018 0zm6 3a4 4 0 10-8 0" />
            </svg>
        )}] : []),
        ...(isAdmin ? [{ name: 'Sucursales', href: 'sucursales.index', current: 'sucursales.*', icon: (
            <svg className={`h-5 w-5 flex-shrink-0 ${!sidebarCollapsed ? 'mr-3' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0zM15 11a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
        )}] : []),
        ...(isAdmin ? [{ name: 'Envío Gratis', href: 'configuracion-envio.edit', current: 'configuracion-envio.*', icon: (
            <svg className={`h-5 w-5 flex-shrink-0 ${!sidebarCollapsed ? 'mr-3' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
            </svg>
        )}] : []),
    ];

    return (
        <div className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100">
            {/* Sidebar para móvil */}
            <div className={`fixed inset-0 z-50 lg:hidden ${sidebarOpen ? '' : 'hidden'}`}>
                <div className="fixed inset-0 bg-gray-900 bg-opacity-50 backdrop-blur-sm transition-opacity" onClick={() => setSidebarOpen(false)}></div>
                <div className="fixed inset-0 flex h-[100dvh] w-full flex-col bg-white">
                    <div className="flex h-[calc(5rem+env(safe-area-inset-top))] flex-shrink-0 items-center justify-between px-6 pt-[env(safe-area-inset-top)] bg-[#6000ca]">
                        <Link href="/">
                            <span className="text-white text-xl font-bold">Chisperio</span>
                        </Link>
                        <button onClick={() => setSidebarOpen(false)} className="p-2 -mr-2 rounded-lg text-white hover:bg-white/20 transition-colors" aria-label="Cerrar menú">
                            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                    </div>
                    {/* Todo lo que está debajo del encabezado scrollea junto (menú + datos del usuario),
                        así se llega a "Cerrar sesión" aunque la pantalla sea baja. */}
                    <div className="flex-1 overflow-y-auto overscroll-contain">
                    <nav className="space-y-2 px-4 py-6">
                        {navigation.map((item) => (
                            <Link
                                key={item.name}
                                href={route(item.href)}
                                className={`group flex items-center px-4 py-3 text-sm font-medium rounded-xl transition-all duration-200 ${
                                    route().current(item.current)
                                        ? 'bg-[#6000ca]/10 text-[#6000ca] ring-1 ring-[#6000ca]/15'
                                        : 'text-gray-700 hover:bg-gray-50 hover:text-[#6000ca]'
                                }`}
                            >
                                {item.icon}
                                {item.name}
                            </Link>
                        ))}
                    </nav>
                    <div className="border-t border-gray-100 p-4">
                        <a
                            href="/"
                            className="group flex items-center px-4 py-3 text-sm font-medium rounded-xl transition-all duration-200 text-gray-700 hover:text-[#6000ca] bg-white/50 hover:bg-white/70 border border-gray-200/50 mb-4"
                        >
                            <svg className="h-5 w-5 mr-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
                            </svg>
                            Sitio Principal
                        </a>
                        <div className="mb-3 px-4 py-3 bg-gradient-to-br from-gray-50 to-white rounded-xl">
                            <div className="text-sm font-semibold text-gray-800">{user.name}</div>
                            <div className="text-xs text-gray-500 mt-1">{user.email}</div>
                            {sucursalLabel && (
                                <div className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-[#6000ca]/10 px-2 py-0.5 text-[11px] font-semibold text-[#4f00a8]">
                                    Sucursal {sucursalLabel}
                                </div>
                            )}
                        </div>
                        <div className="space-y-1">
                            <Link
                                href={route('profile.edit')}
                                className="flex items-center px-4 py-2 text-sm font-medium text-gray-700 rounded-lg hover:bg-gray-50 hover:text-[#6000ca] transition-all"
                            >
                                <svg className="h-5 w-5 mr-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                                </svg>
                                Perfil
                            </Link>
                            <Link
                                href={route('logout')}
                                method="post"
                                as="button"
                                className="flex items-center w-full text-left px-4 py-2 text-sm font-medium text-gray-700 rounded-lg hover:bg-red-50 hover:text-red-600 transition-all"
                            >
                                <svg className="h-5 w-5 mr-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                                </svg>
                                Cerrar Sesión
                            </Link>
                        </div>
                    </div>
                    </div>
                </div>
            </div>

            {/* Sidebar para desktop */}
            <div className={`hidden lg:fixed lg:inset-y-0 lg:flex lg:flex-col transition-all duration-300 ${sidebarCollapsed ? 'lg:w-20' : 'lg:w-72'}`}>
                <div className="flex flex-col flex-grow bg-white shadow-xl overflow-y-auto overflow-x-hidden">
                    <div className={`flex h-16 min-h-[4rem] flex-shrink-0 items-center bg-[#6000ca] ${sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-6'}`}>
                        {!sidebarCollapsed && (
                            <Link href="/" className="flex min-w-0 items-center">
                                <img
                                    src="/images/logo-chisperio.png"
                                    alt="Chisperío"
                                    className="h-12 w-auto max-w-40 object-contain"
                                />
                            </Link>
                        )}
                        <button
                            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                            className="p-2 rounded-lg text-white hover:bg-white/20 transition-all"
                            title={sidebarCollapsed ? 'Expandir menú' : 'Contraer menú'}
                        >
                            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                {sidebarCollapsed ? (
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 5l7 7-7 7M5 5l7 7-7 7" />
                                ) : (
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
                                )}
                            </svg>
                        </button>
                    </div>
                    <nav className={`flex-1 space-y-2 py-6 ${sidebarCollapsed ? 'px-3' : 'px-4'}`}>
                        {navigation.map((item) => (
                            <Link
                                key={item.name}
                                href={route(item.href)}
                                className={`group flex items-center py-3 text-sm font-medium rounded-xl transition-all duration-200 ${
                                    route().current(item.current)
                                        ? 'bg-[#6000ca]/10 text-[#6000ca] ring-1 ring-[#6000ca]/15'
                                        : 'text-gray-700 hover:bg-gray-50 hover:text-[#6000ca]'
                                } ${sidebarCollapsed ? 'justify-center px-0' : 'px-4'}`}
                                title={sidebarCollapsed ? item.name : ''}
                            >
                                {item.icon}
                                {!sidebarCollapsed && item.name}
                            </Link>
                        ))}
                    </nav>
                    <div className={`flex-shrink-0 border-t border-gray-100 ${sidebarCollapsed ? 'p-3' : 'p-4'}`}>
                        <a
                            href="/"
                            className={`group flex items-center py-3 text-sm font-medium rounded-xl transition-all duration-200 text-gray-700 hover:text-[#6000ca] bg-white/50 hover:bg-white/70 border border-gray-200/50 mb-4 ${sidebarCollapsed ? 'justify-center px-0' : 'px-4'}`}
                            title={sidebarCollapsed ? 'Sitio Principal' : ''}
                        >
                            <svg className={`h-5 w-5 flex-shrink-0 ${!sidebarCollapsed ? 'mr-3' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
                            </svg>
                            {!sidebarCollapsed && 'Sitio Principal'}
                        </a>
                        {!sidebarCollapsed ? (
                            <Dropdown>
                                <Dropdown.Trigger>
                                    <button className="flex w-full items-center justify-between text-left px-4 py-3 bg-gradient-to-br from-gray-50 to-white rounded-xl hover:shadow-md transition-all">
                                        <div className="flex items-center">
                                            <div className="h-10 w-10 rounded-full bg-[#6000ca] flex items-center justify-center text-white font-bold mr-3">
                                                {user.name.charAt(0).toUpperCase()}
                                            </div>
                                            <div>
                                                <div className="text-sm font-semibold text-gray-800">{user.name}</div>
                                                <div className="text-xs text-gray-500">{user.email}</div>
                                                {sucursalLabel && (
                                                    <div className="text-[11px] font-semibold text-[#4f00a8]">Sucursal {sucursalLabel}</div>
                                                )}
                                            </div>
                                        </div>
                                        <svg className="h-5 w-5 text-gray-400" fill="currentColor" viewBox="0 0 20 20">
                                            <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
                                        </svg>
                                    </button>
                                </Dropdown.Trigger>
                                <Dropdown.Content position="top" align="left">
                                    <Dropdown.Link href={route('profile.edit')}>Perfil</Dropdown.Link>
                                    <Dropdown.Link href={route('logout')} method="post" as="button">
                                        Cerrar Sesión
                                    </Dropdown.Link>
                                </Dropdown.Content>
                            </Dropdown>
                        ) : (
                            <div className="flex flex-col items-center space-y-2">
                                <div className="h-10 w-10 rounded-full bg-[#6000ca] flex items-center justify-center text-white font-bold">
                                    {user.name.charAt(0).toUpperCase()}
                                </div>
                                <Dropdown>
                                    <Dropdown.Trigger>
                                        <button className="p-2 rounded-lg hover:bg-gray-100 transition-all" title="Opciones">
                                            <svg className="h-5 w-5 text-gray-600" fill="currentColor" viewBox="0 0 20 20">
                                                <path d="M10 6a2 2 0 110-4 2 2 0 010 4zM10 12a2 2 0 110-4 2 2 0 010 4zM10 18a2 2 0 110-4 2 2 0 010 4z" />
                                            </svg>
                                        </button>
                                    </Dropdown.Trigger>
                                    <Dropdown.Content position="top" align="left">
                                        <Dropdown.Link href={route('profile.edit')}>Perfil</Dropdown.Link>
                                        <Dropdown.Link href={route('logout')} method="post" as="button">
                                            Cerrar Sesión
                                        </Dropdown.Link>
                                    </Dropdown.Content>
                                </Dropdown>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Contenido principal */}
            <div className={`transition-all duration-300 ${sidebarCollapsed ? 'lg:pl-20' : 'lg:pl-72'}`}>
                {/* Barra superior móvil */}
                <div className="sticky top-0 z-10 flex h-[calc(4rem+env(safe-area-inset-top))] flex-shrink-0 bg-white pt-[env(safe-area-inset-top)] shadow-sm lg:hidden">
                    <button
                        onClick={() => setSidebarOpen(true)}
                        className="m-2 rounded-lg bg-[#6000ca] px-3 text-white hover:bg-[#4f00a8] focus:outline-none focus:ring-2 focus:ring-[#6000ca] focus:ring-offset-2 transition-colors"
                    >
                        <span className="sr-only">Abrir menú</span>
                        <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                        </svg>
                    </button>
                    <div className="flex flex-1 justify-between px-4">
                        <div className="flex flex-1 items-center">
                            <span className="text-lg font-bold text-[#6000ca]">Chisperio</span>
                        </div>
                    </div>
                </div>

                {header && (
                    <header className="bg-white shadow-sm">
                        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
                            {header}
                        </div>
                    </header>
                )}

                <main className="pb-8">{children}</main>
            </div>
        </div>
    );
}
