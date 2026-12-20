import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { Head, Link, router } from '@inertiajs/react';
import { formatearDiaCalendario } from '@/lib/fecha';
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const formatearPrecio = (precio) =>
    new Intl.NumberFormat('es-AR', {
        style: 'currency',
        currency: 'ARS',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(precio);

const formatearPrecioCorto = (precio) =>
    new Intl.NumberFormat('es-AR', {
        style: 'currency',
        currency: 'ARS',
        notation: 'compact',
        maximumFractionDigits: 1,
    }).format(precio);

const formatearEntero = (n) => new Intl.NumberFormat('es-AR').format(n);

const capitalizarInicio = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1);

// Los meses y días vienen resueltos en hora argentina desde el back: son fechas puras (lib/fecha.js).
const nombreDelMes = (mes) =>
    capitalizarInicio(formatearDiaCalendario(`${mes}-01`, { month: 'long', year: 'numeric' }));

const formatearDia = (fechaIso) => formatearDiaCalendario(fechaIso, { day: '2-digit', month: 'short' });

// Color de cada estado en la barra de proporción (los mismos tonos que las etiquetas del listado de pedidos).
const COLOR_ESTADO = {
    pendiente: 'bg-yellow-400',
    despachado: 'bg-green-500',
    cancelado: 'bg-red-500',
    confirmado: 'bg-blue-500',
    empaquetado: 'bg-indigo-500',
    entregado: 'bg-emerald-500',
    anulado: 'bg-rose-400',
};

function Icon({ path, className = 'h-6 w-6' }) {
    return (
        <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
            {path}
        </svg>
    );
}

const trazo = (d) => <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={d} />;

const ICONOS = {
    ventas: trazo('M12 8c-1.657 0-3 .672-3 1.5S10.343 11 12 11s3 .672 3 1.5-1.343 1.5-3 1.5m0-6V6m0 9v1.5m0-9c1.11 0 2.08.402 2.599 1M9.401 15c.52.598 1.487 1 2.599 1M21 12a9 9 0 11-18 0 9 9 0 0118 0z'),
    pedidos: trazo('M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2'),
    despachados: trazo('M5 13l4 4L19 7'),
    pendientes: trazo('M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z'),
    cancelados: trazo('M6 18L18 6M6 6l12 12'),
    ticket: trazo('M9 7h6m-6 4h6m-6 4h4M5 3h14a2 2 0 012 2v14l-3-2-3 2-3-2-3 2-3-2-3 2V5a2 2 0 012-2z'),
};

/** Variación contra el mes anterior. `invertir`: que suba es malo (pendientes, cancelados). */
function Variacion({ datos, formato = formatearEntero, invertir = false }) {
    const { variacion_pct: pct, anterior } = datos;

    if (pct === null) {
        return (
            <div className="mt-2 text-xs text-gray-400">
                Mes anterior: {formato(anterior)} · sin base para comparar
            </div>
        );
    }

    const igual = pct === 0;
    const sube = pct > 0;
    const bueno = invertir ? !sube : sube;
    const color = igual ? 'text-gray-500' : bueno ? 'text-green-600' : 'text-red-600';

    return (
        <div className="mt-2 text-xs text-gray-500">
            <span className={`font-semibold ${color}`}>
                {igual ? '=' : sube ? '▲' : '▼'} {sube ? '+' : ''}
                {pct.toLocaleString('es-AR')}%
            </span>{' '}
            vs. mes anterior ({formato(anterior)})
        </div>
    );
}

function Tarjeta({ label, value, fecha, icon, href, children }) {
    const contenido = (
        <>
            <div className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-[#6000ca]/10 text-[#6000ca] mb-3">
                <Icon path={icon} />
            </div>
            <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">{label}</div>
            <div className="mt-1 text-xl sm:text-2xl font-bold text-gray-900 truncate">{value}</div>
            <div className="mt-0.5 text-[11px] font-medium uppercase tracking-wide text-[#6000ca]/70">{fecha}</div>
            {children}
        </>
    );

    const clases = 'admin-card block h-full bg-white rounded-2xl shadow-lg p-4 sm:p-5';

    return href ? (
        <Link
            href={href}
            className={`${clases} transition-all duration-300 hover:shadow-2xl hover:-translate-y-1 active:scale-95`}
        >
            {contenido}
        </Link>
    ) : (
        <div className={clases}>{contenido}</div>
    );
}

function BarraDeEstados({ estados, total }) {
    return (
        <div className="admin-card bg-white rounded-2xl shadow-lg p-4 sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-1 mb-3">
                <h3 className="text-lg font-bold text-gray-900">Estado actual de los pedidos del mes</h3>
                <span className="text-xs text-gray-500">{formatearEntero(total)} pedidos creados en el mes</span>
            </div>

            <div className="flex h-4 w-full overflow-hidden rounded-full bg-gray-100" role="img" aria-label="Proporción de pedidos por estado">
                {estados.map((estado) => (
                    <div
                        key={estado.clave}
                        className={COLOR_ESTADO[estado.clave] ?? 'bg-gray-400'}
                        style={{ width: `${(estado.cantidad / total) * 100}%` }}
                        title={`${estado.label}: ${estado.cantidad}`}
                    />
                ))}
            </div>

            <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-gray-600">
                {estados.map((estado) => (
                    <li key={estado.clave} className="inline-flex items-center gap-2">
                        <span className={`inline-block h-2.5 w-2.5 rounded-full ${COLOR_ESTADO[estado.clave] ?? 'bg-gray-400'}`} />
                        {estado.label}: <span className="font-semibold text-gray-900">{formatearEntero(estado.cantidad)}</span>
                        <span className="text-gray-400">({Math.round((estado.cantidad / total) * 100)}%)</span>
                    </li>
                ))}
            </ul>
            <p className="mt-2 text-xs text-gray-400">Por fecha de creación del pedido y su estado de hoy.</p>
        </div>
    );
}

function TooltipDelGrafico({ active, payload }) {
    if (!active || !payload?.length) {
        return null;
    }

    const punto = payload[0].payload;

    return (
        <div className="admin-card rounded-lg bg-white shadow-lg border border-gray-100 px-3 py-2 text-sm">
            <div className="font-semibold text-gray-800 capitalize">{formatearDia(punto.fecha)}</div>
            <div className="text-[#6000ca]">Ventas: {formatearPrecio(punto.ventas)}</div>
            <div className="text-amber-600">Pedidos: {punto.pedidos}</div>
        </div>
    );
}

function GraficoDiario({ serie }) {
    return (
        <div className="admin-card bg-white rounded-2xl shadow-lg p-4 sm:p-6">
            <h3 className="text-lg font-bold text-gray-900">Evolución diaria</h3>
            <p className="mb-4 text-xs text-gray-500">
                Barras: ventas del día (fecha de venta). Línea: pedidos creados ese día. Días en hora argentina.
            </p>

            <div className="h-64 sm:h-72">
                <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={serie} margin={{ top: 8, right: 0, left: -4, bottom: 0 }}>
                        <CartesianGrid vertical={false} stroke="#f1f5f9" />
                        <XAxis
                            dataKey="fecha"
                            tickFormatter={(fecha) => fecha.slice(8)}
                            tick={{ fontSize: 11, fill: '#9CA3AF' }}
                            axisLine={false}
                            tickLine={false}
                            interval="preserveStartEnd"
                            minTickGap={8}
                        />
                        <YAxis
                            yAxisId="ventas"
                            tickFormatter={formatearPrecioCorto}
                            tick={{ fontSize: 11, fill: '#9CA3AF' }}
                            axisLine={false}
                            tickLine={false}
                            width={56}
                        />
                        <YAxis
                            yAxisId="pedidos"
                            orientation="right"
                            allowDecimals={false}
                            tick={{ fontSize: 11, fill: '#d97706' }}
                            axisLine={false}
                            tickLine={false}
                            width={28}
                        />
                        <Tooltip content={<TooltipDelGrafico />} cursor={{ fill: '#6000ca10' }} />
                        <Bar yAxisId="ventas" dataKey="ventas" fill="#6000ca" radius={[3, 3, 0, 0]} maxBarSize={22} />
                        <Line yAxisId="pedidos" type="monotone" dataKey="pedidos" stroke="#f59e0b" strokeWidth={2} dot={false} />
                    </ComposedChart>
                </ResponsiveContainer>
            </div>
        </div>
    );
}

function Tabla({ titulo, nota, columnas, filas, vacio }) {
    return (
        <div className="admin-card bg-white rounded-2xl shadow-lg p-4 sm:p-6">
            <h3 className="text-lg font-bold text-gray-900">{titulo}</h3>
            {nota && <p className="mt-0.5 mb-3 text-xs text-gray-500">{nota}</p>}

            {filas.length === 0 ? (
                <p className="mt-3 text-sm text-gray-500">{vacio}</p>
            ) : (
                <div className="overflow-x-auto">
                    <table className="min-w-full text-sm">
                        <thead>
                            <tr className="text-xs uppercase tracking-wider text-gray-500">
                                {columnas.map((columna, i) => (
                                    <th key={columna} className={`py-2 font-semibold ${i === 0 ? 'text-left' : 'text-right pl-3'}`}>
                                        {columna}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {filas.map((fila, i) => (
                                <tr key={`${fila[0]}-${i}`}>
                                    {fila.map((celda, j) => (
                                        <td
                                            key={j}
                                            className={`py-2 ${j === 0 ? 'text-left text-gray-800 font-medium max-w-[14rem] truncate' : 'text-right pl-3 tabular-nums text-gray-700 whitespace-nowrap'}`}
                                        >
                                            {celda}
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}

export default function Index({ mes, mesActual, mesAnterior, mesSiguiente, esMesFuturo, metricas }) {
    const { resumen, estados, pendientes_global: pendientesGlobal, hoy, serie, top_productos, top_combos, por_sucursal, por_pago, vacio } = metricas;

    const irAlMes = (nuevoMes) => {
        if (!nuevoMes) {
            return;
        }

        router.get(route('metricas.index'), { mes: nuevoMes }, { preserveState: true, preserveScroll: true, replace: true });
    };

    // Las tarjetas de estado llevan al listado de pedidos de ESE mes (con la misma fecha que usa la tarjeta).
    const enListado = (estado, fecha) => route('pedidos.index', { estado, mes, fecha });

    const totalMes = resumen.pedidos.actual;
    const otrosEstados = estados.filter((e) => !e.principal);
    const hayAntiguos = pendientesGlobal.cantidad > 0;

    return (
        <AuthenticatedLayout
            header={
                <div>
                    <h2 className="text-2xl font-bold text-[#6000ca]">Métricas</h2>
                    <p className="mt-1 text-sm text-gray-500">
                        Ventas y pedidos de la tienda, mes por mes (meses calendario en hora argentina)
                    </p>
                </div>
            }
        >
            <Head title="Métricas" />

            <div className="py-8">
                <div className="mx-auto max-w-7xl sm:px-6 lg:px-8 space-y-6">
                    {/* Selector de mes + indicadores globales */}
                    <div className="px-4 sm:px-0">
                        <div className="admin-card bg-white rounded-2xl shadow-lg p-4 sm:p-5 flex flex-wrap items-center gap-3 justify-between">
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => irAlMes(mesAnterior)}
                                    className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-[#6000ca] transition-colors"
                                    aria-label="Mes anterior"
                                >
                                    <Icon className="h-5 w-5" path={trazo('M15 19l-7-7 7-7')} />
                                </button>

                                <input
                                    type="month"
                                    value={mes}
                                    onChange={(e) => e.target.value && irAlMes(e.target.value)}
                                    className="rounded-lg border-gray-300 text-sm focus:border-[#6000ca] focus:ring-[#6000ca]"
                                    aria-label="Mes"
                                />

                                <button
                                    type="button"
                                    onClick={() => irAlMes(mesSiguiente)}
                                    disabled={!mesSiguiente}
                                    className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-[#6000ca] transition-colors disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-gray-500"
                                    aria-label="Mes siguiente"
                                >
                                    <Icon className="h-5 w-5" path={trazo('M9 5l7 7-7 7')} />
                                </button>

                                {mes !== mesActual && (
                                    <button
                                        type="button"
                                        onClick={() => irAlMes(mesActual)}
                                        className="ml-1 px-3 py-2 rounded-lg bg-gray-100 text-sm font-medium text-gray-700 hover:bg-gray-200"
                                    >
                                        Mes actual
                                    </button>
                                )}
                            </div>

                            <div className="text-sm text-gray-600">
                                <span className="font-semibold text-gray-900">Hoy:</span> {formatearEntero(hoy.pedidos)}{' '}
                                {hoy.pedidos === 1 ? 'pedido' : 'pedidos'} · ventas {formatearPrecio(hoy.ventas)}
                            </div>
                        </div>
                        <h3 className="mt-3 px-1 text-xl font-bold text-gray-900">{nombreDelMes(mes)}</h3>
                    </div>

                    {/* Pendientes de hoy, sin importar el mes mirado */}
                    {hayAntiguos && (
                        <div className="px-4 sm:px-0">
                            <Link
                                href={route('pedidos.index', { estado: 'pendiente' })}
                                className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-yellow-300 bg-yellow-50 px-4 py-3 text-sm text-yellow-900 hover:bg-yellow-100"
                            >
                                <span className="font-bold">
                                    {formatearEntero(pendientesGlobal.cantidad)} {pendientesGlobal.cantidad === 1 ? 'pendiente' : 'pendientes'} en total
                                </span>
                                <span>
                                    (de todos los meses) · el más viejo hace {pendientesGlobal.mas_viejo_dias}{' '}
                                    {pendientesGlobal.mas_viejo_dias === 1 ? 'día' : 'días'}
                                    {pendientesGlobal.mas_viejo_desde && ` (desde el ${formatearDia(pendientesGlobal.mas_viejo_desde)})`}
                                </span>
                            </Link>
                        </div>
                    )}

                    {esMesFuturo && (
                        <div className="px-4 sm:px-0">
                            <div className="rounded-2xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-600 shadow">
                                Este mes todavía no empezó, así que no hay datos para mostrar.
                            </div>
                        </div>
                    )}

                    {/* Tarjetas de resumen */}
                    <div className="px-4 sm:px-0 grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                        <Tarjeta
                            label="Ventas"
                            value={formatearPrecio(resumen.ventas.actual)}
                            fecha="Por fecha de venta"
                            icon={ICONOS.ventas}
                        >
                            <div className="mt-0.5 text-xs text-gray-500">
                                {formatearEntero(resumen.ventas.cantidad)} {resumen.ventas.cantidad === 1 ? 'venta' : 'ventas'} · sin cancelados, sin recargo ni envío
                            </div>
                            <Variacion datos={resumen.ventas} formato={formatearPrecio} />
                            {resumen.ventas.recargo > 0 && (
                                <div className="mt-1 text-xs text-gray-500">
                                    Recargo por cuotas cobrado (aparte, no incluido): {formatearPrecio(resumen.ventas.recargo)} en{' '}
                                    {formatearEntero(resumen.ventas.ventas_con_tarjeta)} {resumen.ventas.ventas_con_tarjeta === 1 ? 'venta' : 'ventas'}
                                </div>
                            )}
                        </Tarjeta>

                        <Tarjeta
                            label="Pedidos"
                            value={formatearEntero(totalMes)}
                            fecha="Por fecha de creación"
                            icon={ICONOS.pedidos}
                            href={totalMes > 0 ? enListado('todos', 'creacion') : undefined}
                        >
                            <div className="mt-0.5 text-xs text-gray-500">Todos los estados</div>
                            <Variacion datos={resumen.pedidos} />
                        </Tarjeta>

                        <Tarjeta
                            label="Despachados"
                            value={formatearEntero(resumen.despachados.actual)}
                            fecha="Por fecha de despacho"
                            icon={ICONOS.despachados}
                            href={resumen.despachados.actual > 0 ? enListado('despachado', 'despacho') : undefined}
                        >
                            <Variacion datos={resumen.despachados} />
                            {resumen.despachados.sin_fecha > 0 && (
                                <div className="mt-1 text-xs text-amber-700">
                                    Sin fecha de despacho: {formatearEntero(resumen.despachados.sin_fecha)} (en total, no entran en ningún mes)
                                </div>
                            )}
                        </Tarjeta>

                        <Tarjeta
                            label="Pendientes"
                            value={formatearEntero(resumen.pendientes.actual)}
                            fecha="Por fecha de creación"
                            icon={ICONOS.pendientes}
                            href={resumen.pendientes.actual > 0 ? enListado('pendiente', 'creacion') : undefined}
                        >
                            <div className="mt-0.5 text-xs text-gray-500">Pedidos del mes que siguen pendientes hoy</div>
                            <Variacion datos={resumen.pendientes} invertir />
                        </Tarjeta>

                        <Tarjeta
                            label="Cancelados"
                            value={formatearEntero(resumen.cancelados.actual)}
                            fecha="Por fecha de creación"
                            icon={ICONOS.cancelados}
                            href={resumen.cancelados.actual > 0 ? enListado('cancelado', 'creacion') : undefined}
                        >
                            <div className="mt-0.5 text-xs text-gray-500">
                                {resumen.cancelados.tasa_pct === null
                                    ? 'Tasa de cancelación: sin pedidos'
                                    : `Tasa de cancelación: ${resumen.cancelados.tasa_pct.toLocaleString('es-AR')}% de los pedidos`}
                            </div>
                            <Variacion datos={resumen.cancelados} invertir />
                        </Tarjeta>

                        <Tarjeta
                            label="Ticket promedio"
                            value={formatearPrecio(resumen.ticket_promedio.actual)}
                            fecha="Por fecha de venta"
                            icon={ICONOS.ticket}
                        >
                            <div className="mt-0.5 text-xs text-gray-500">Ventas ÷ cantidad de ventas</div>
                            <Variacion datos={resumen.ticket_promedio} formato={formatearPrecio} />
                        </Tarjeta>
                    </div>

                    {/* Otros estados (pedidos reservados en el Central): solo cuando hay datos */}
                    {otrosEstados.length > 0 && (
                        <div className="px-4 sm:px-0">
                            <div className="admin-card bg-white rounded-2xl shadow-lg p-4 sm:p-5">
                                <h3 className="text-base font-bold text-gray-900">Otros estados</h3>
                                <p className="text-xs text-gray-500">
                                    Pedidos del mes en estados que llegan del Sistema Central (por fecha de creación). No se los asimila a «despachado».
                                </p>
                                <div className="mt-3 flex flex-wrap gap-2">
                                    {otrosEstados.map((estado) => (
                                        <Link
                                            key={estado.clave}
                                            href={enListado(estado.clave, 'creacion')}
                                            className="inline-flex items-center gap-2 rounded-lg bg-gray-100 px-3 py-2 text-sm text-gray-700 hover:bg-gray-200"
                                        >
                                            <span className={`inline-block h-2.5 w-2.5 rounded-full ${COLOR_ESTADO[estado.clave] ?? 'bg-gray-400'}`} />
                                            {estado.label}
                                            <span className="font-bold text-gray-900">{formatearEntero(estado.cantidad)}</span>
                                        </Link>
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}

                    {vacio ? (
                        !esMesFuturo && (
                            <div className="px-4 sm:px-0">
                                <div className="admin-card bg-white rounded-2xl shadow-lg p-10 text-center">
                                    <p className="text-lg font-bold text-gray-900">Sin pedidos en {nombreDelMes(mes)}</p>
                                    <p className="mt-1 text-sm text-gray-500">No hay pedidos creados, ventas ni despachos en este mes.</p>
                                </div>
                            </div>
                        )
                    ) : (
                        <>
                            {totalMes > 0 && (
                                <div className="px-4 sm:px-0">
                                    <BarraDeEstados estados={estados} total={totalMes} />
                                </div>
                            )}

                            <div className="px-4 sm:px-0">
                                <GraficoDiario serie={serie} />
                            </div>

                            <div className="px-4 sm:px-0 grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
                                <Tabla
                                    titulo="Productos más vendidos"
                                    nota="Solo ventas (sin cancelados ni pendientes). Monto de las líneas, antes de descuentos."
                                    columnas={['Producto', 'Unid.', 'Monto']}
                                    filas={top_productos.map((p) => [p.nombre, formatearEntero(p.unidades), formatearPrecio(p.monto)])}
                                    vacio="Sin productos vendidos en este mes."
                                />
                                <Tabla
                                    titulo="Combos más vendidos"
                                    nota="Solo ventas (sin cancelados ni pendientes). Monto de las líneas, antes de descuentos."
                                    columnas={['Combo', 'Unid.', 'Monto']}
                                    filas={top_combos.map((c) => [c.nombre, formatearEntero(c.unidades), formatearPrecio(c.monto)])}
                                    vacio="Sin combos vendidos en este mes."
                                />
                                <Tabla
                                    titulo="Ventas por sucursal"
                                    columnas={['Sucursal', 'Ventas', 'Monto']}
                                    filas={por_sucursal.map((s) => [s.nombre, formatearEntero(s.cantidad), formatearPrecio(s.monto)])}
                                    vacio="Sin ventas en este mes."
                                />
                                <Tabla
                                    titulo="Ventas por medio de pago"
                                    nota="«Sin plan de tarjeta» puede ser efectivo, transferencia u otros: el pedido no guarda cuál fue. El recargo no está incluido en el monto."
                                    columnas={['Medio', 'Ventas', 'Monto', 'Recargo']}
                                    filas={por_pago.map((p) => [
                                        p.nombre,
                                        formatearEntero(p.cantidad),
                                        formatearPrecio(p.monto),
                                        p.tarjeta ? formatearPrecio(p.recargo) : '—',
                                    ])}
                                    vacio="Sin ventas en este mes."
                                />
                            </div>
                        </>
                    )}
                </div>
            </div>
        </AuthenticatedLayout>
    );
}
