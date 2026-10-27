import { useState } from 'react';
import { useForm } from '@inertiajs/react';
import {
    DATOS_DE_ENVIO,
    sucursalLabel,
    abrirWhatsApp,
    buildPedidoClienteMessage,
    buildPedidoDatosFaltantesMessage,
    datosDeEnvioFaltantes,
    normalizarTelefonoWhatsApp,
    sucursalSugeridaId,
} from '@/lib/whatsapp';
import { formatearFechaHora } from '@/lib/fecha';

const CAMPO =
    'block w-full rounded-lg border-gray-300 text-sm shadow-sm focus:border-[#6000ca] focus:ring focus:ring-[#6000ca] focus:ring-opacity-50';

function Dato({ label, value }) {
    return (
        <div>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-gray-500">{label}</div>
            <div className="text-sm text-gray-900">{value || <span className="italic text-gray-400">Sin dato</span>}</div>
        </div>
    );
}

function Campo({ label, error, children, className = '' }) {
    return (
        <label className={`block text-xs font-semibold uppercase tracking-wider text-gray-500 ${className}`}>
            {label}
            <div className="mt-1 normal-case tracking-normal">{children}</div>
            {error && <p className="mt-1 text-xs font-medium normal-case tracking-normal text-red-600">{error}</p>}
        </label>
    );
}

const IconoWhatsApp = () => (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
);

/**
 * Tarjeta «Datos del cliente» de la ficha del pedido (checkout mínimo). El checkout ya no pide DNI, localidad ni código postal:
 * acá se ven con un chip ✔/⚠ (un envío con transportista no se confirma sin DNI, localidad, CP y teléfono; un retiro en oficina
 * no pide nada de eso), se completan en el lugar y se le pueden pedir al cliente por WhatsApp. Guardar hace el PUT al Central con
 * las líneas actuales (no toca el pedido).
 */
export default function DatosClientePedido({ pedido, puedeEditar }) {
    const [editando, setEditando] = useState(false);
    const esRetiro = pedido.tipo_entrega === 'retiro';
    const telefonoWhatsApp = normalizarTelefonoWhatsApp(pedido.cliente_telefono);

    // Qué datos cuentan: un retiro solo necesita poder avisar al cliente (teléfono); un envío, los cuatro.
    const requeridos = esRetiro ? DATOS_DE_ENVIO.filter(({ campo }) => campo === 'cliente_telefono') : DATOS_DE_ENVIO;
    const faltantes = datosDeEnvioFaltantes(pedido).filter(({ campo }) => requeridos.some((r) => r.campo === campo));

    const form = useForm({
        cliente_nombre: pedido.cliente_nombre ?? '',
        cliente_telefono: pedido.cliente_telefono ?? '',
        cliente_dni: pedido.cliente_dni ?? '',
        cliente_provincia: pedido.cliente_provincia ?? '',
        cliente_ciudad: pedido.cliente_ciudad ?? '',
        cliente_codigo_postal: pedido.cliente_codigo_postal ?? '',
    });

    // Con reserva en el Central, cambiar la provincia a otra zona pasa el pedido a la otra sucursal (y a su punto).
    const cambiaDeSucursal =
        Boolean(pedido.rukoz_ref) &&
        !esRetiro &&
        form.data.cliente_provincia.trim() !== '' &&
        sucursalSugeridaId(form.data.cliente_provincia) !== sucursalSugeridaId(pedido.cliente_provincia);

    const guardar = (e) => {
        e.preventDefault();
        form.patch(route('pedidos.cliente', pedido.id), {
            preserveScroll: true,
            onSuccess: () => {
                form.setDefaults();
                setEditando(false);
            },
        });
    };

    const set = (campo) => (e) => form.setData(campo, e.target.value);

    return (
        <div className="admin-card rounded-2xl bg-white p-6 shadow-lg">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                    <h3 className="text-lg font-bold text-gray-900">Datos del cliente</h3>
                    <span
                        className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold ${
                            esRetiro ? 'border-sky-300 bg-sky-100 text-sky-800' : 'border-gray-300 bg-gray-100 text-gray-700'
                        }`}
                    >
                        {esRetiro ? `Retiro en oficina${sucursalLabel(pedido.sucursal) ? ` · ${sucursalLabel(pedido.sucursal)}` : ''}` : 'Envío'}
                    </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {puedeEditar && !editando && (
                        <button
                            type="button"
                            onClick={() => setEditando(true)}
                            className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 transition-all hover:bg-gray-50"
                        >
                            Editar datos
                        </button>
                    )}
                    {faltantes.length > 0 && telefonoWhatsApp && (
                        <button
                            type="button"
                            onClick={() => abrirWhatsApp(telefonoWhatsApp, buildPedidoDatosFaltantesMessage(pedido, faltantes))}
                            className="inline-flex items-center gap-2 rounded-lg border border-[#25D366] bg-white px-4 py-2 text-sm font-semibold text-[#128c4a] transition-all hover:bg-green-50 active:scale-95"
                            title="Abre WhatsApp con un mensaje que le pide al cliente lo que falta"
                        >
                            <IconoWhatsApp /> Pedir datos por WhatsApp
                        </button>
                    )}
                    {telefonoWhatsApp && (
                        <button
                            type="button"
                            onClick={() => abrirWhatsApp(telefonoWhatsApp, buildPedidoClienteMessage(pedido))}
                            className="inline-flex items-center gap-2 rounded-lg bg-[#25D366] px-4 py-2 text-sm font-semibold text-white transition-all duration-200 hover:bg-[#1ebe5b] active:scale-95"
                            title="Abre WhatsApp con el resumen del pedido"
                        >
                            <IconoWhatsApp /> Contactar por WhatsApp
                        </button>
                    )}
                </div>
            </div>

            {/* Chips: lo que el empaquetador necesita para despachar */}
            <ul className="mb-5 flex flex-wrap gap-2" aria-label="Datos necesarios para despachar">
                {requeridos.map(({ campo, nombre }) => {
                    const completo = String(pedido[campo] ?? '').trim() !== '';
                    return (
                        <li
                            key={campo}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${
                                completo ? 'border-green-300 bg-green-50 text-green-800' : 'border-amber-300 bg-amber-50 text-amber-900'
                            }`}
                        >
                            <span aria-hidden="true">{completo ? '✔' : '⚠'}</span>
                            {nombre}
                            <span className="sr-only">{completo ? ' completo' : ' falta'}</span>
                        </li>
                    );
                })}
                {esRetiro && <li className="self-center text-xs text-gray-500">Retira en la oficina: no hace falta más.</li>}
            </ul>

            {editando ? (
                <form onSubmit={guardar} className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        <Campo label="Nombre" error={form.errors.cliente_nombre}>
                            <input className={CAMPO} value={form.data.cliente_nombre} onChange={set('cliente_nombre')} required />
                        </Campo>
                        <Campo label="Teléfono" error={form.errors.cliente_telefono}>
                            <input className={CAMPO} type="tel" inputMode="tel" value={form.data.cliente_telefono} onChange={set('cliente_telefono')} />
                        </Campo>
                        <Campo label="DNI" error={form.errors.cliente_dni}>
                            <input className={CAMPO} inputMode="numeric" value={form.data.cliente_dni} onChange={set('cliente_dni')} />
                        </Campo>
                        {!esRetiro && (
                            <>
                                <Campo label="Provincia" error={form.errors.cliente_provincia}>
                                    <input className={CAMPO} value={form.data.cliente_provincia} onChange={set('cliente_provincia')} />
                                </Campo>
                                <Campo label="Localidad" error={form.errors.cliente_ciudad}>
                                    <input className={CAMPO} value={form.data.cliente_ciudad} onChange={set('cliente_ciudad')} />
                                </Campo>
                                <Campo label="Código postal" error={form.errors.cliente_codigo_postal}>
                                    <input className={CAMPO} inputMode="numeric" value={form.data.cliente_codigo_postal} onChange={set('cliente_codigo_postal')} />
                                </Campo>
                            </>
                        )}
                    </div>

                    {cambiaDeSucursal && (
                        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                            Con esa provincia el pedido pasa a la sucursal{' '}
                            <strong>{sucursalLabel(sucursalSugeridaId(form.data.cliente_provincia))}</strong> y a su punto de atención en el
                            Central. {sucursalLabel(pedido.sucursal) ? `Hoy está en ${sucursalLabel(pedido.sucursal)}.` : ''}
                        </p>
                    )}
                    {form.errors.estado && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{form.errors.estado}</p>}

                    <div className="flex flex-wrap gap-2">
                        <button
                            type="submit"
                            disabled={form.processing}
                            className="inline-flex items-center rounded-lg bg-[#6000ca] px-4 py-2 text-sm font-semibold text-white transition-all hover:bg-[#4d00a3] disabled:opacity-50"
                        >
                            {form.processing ? 'Guardando…' : 'Guardar datos'}
                        </button>
                        <button
                            type="button"
                            disabled={form.processing}
                            onClick={() => {
                                form.reset();
                                form.clearErrors();
                                setEditando(false);
                            }}
                            className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                        >
                            Cancelar
                        </button>
                    </div>
                </form>
            ) : (
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    <Dato label="Nombre" value={pedido.cliente_nombre} />
                    <Dato label="Teléfono" value={pedido.cliente_telefono} />
                    <Dato label="DNI" value={pedido.cliente_dni} />
                    {!esRetiro && <Dato label="Provincia" value={pedido.cliente_provincia} />}
                    {!esRetiro && <Dato label="Localidad" value={pedido.cliente_ciudad} />}
                    {!esRetiro && <Dato label="Código Postal" value={pedido.cliente_codigo_postal} />}
                    {pedido.cliente_email && <Dato label="Correo electrónico" value={pedido.cliente_email} />}
                    <Dato label="Sucursal de atención" value={sucursalLabel(pedido.sucursal)} />
                    <Dato label="Fecha del pedido" value={formatearFechaHora(pedido.created_at)} />
                </div>
            )}

            {pedido.observaciones && (
                <div className="mt-6 border-t border-gray-100 pt-6">
                    <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-500">Observaciones</div>
                    <p className="whitespace-pre-wrap rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm text-gray-700">{pedido.observaciones}</p>
                </div>
            )}
        </div>
    );
}
