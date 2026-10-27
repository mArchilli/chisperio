import { useEffect, useState } from 'react';
import { Head, Link, router, usePage } from '@inertiajs/react';
import axios from 'axios';
import { useCart } from '@/Context/CartContext';
import LandingHeader from '@/Components/Landing/LandingHeader';
import LandingFooter from '@/Components/Landing/LandingFooter';
import BarraEnvioGratis from '@/Components/BarraEnvioGratis';
import CodigoDescuentoBlock from '@/Components/CodigoDescuentoBlock';
import InfoCuotas from '@/Components/InfoCuotas';
import BarraCtaMovil, { ESPACIO_BARRA_CTA_MOVIL } from '@/Components/BarraCtaMovil';
import {
    buildOrderMessage,
    abrirWhatsApp,
    getSucursal,
    sucursalSugeridaId,
    getSucursalesActivas,
    provinciasDelCheckout,
    recordarMensaje,
} from '@/lib/whatsapp';
import { borrarClienteGuardado, guardarCliente, leerClienteGuardado } from '@/lib/clienteGuardado';
import { itemsIncluidosCombo } from '@/lib/combo';
import ComboLineaDetalle from '@/Components/ComboLineaDetalle';
import { track, cartItemContentId, CURRENCY } from '@/lib/pixel';

// Las provincias vienen del servidor (las mismas 24 que tienen sucursal asignada): ver SucursalesService::asignacion().

const formatPrice = (price) =>
    new Intl.NumberFormat('es-AR', {
        style: 'currency',
        currency: 'ARS',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
    }).format(price);

const inputBase =
    'h-[3.25rem] w-full rounded-2xl border bg-[#fcfbfd] px-4 text-base font-medium text-[#1c1b1b] placeholder:font-normal placeholder:text-[#b8afc0] transition-all focus:border-[#6000ca] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#6000ca]/10';

function ArrowIcon({ className = 'h-4 w-4' }) {
    return (
        <svg
            className={className}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2.25}
            aria-hidden="true"
        >
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14m-5-5 5 5-5 5" />
        </svg>
    );
}

// `htmlFor` ata la etiqueta a su campo (id): hace falta para el autocompletado del navegador y para los lectores de pantalla.
function FormField({ label, htmlFor, required, error, help, children }) {
    return (
        <div data-field-error={error ? 'true' : undefined}>
            <label htmlFor={htmlFor} className="mb-2 block text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#4b4356]">
                {label}
                {required && <span className="ml-1 text-[#FF00D4]">*</span>}
            </label>
            {children}
            {error ? (
                <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-[#ba1a1a]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#ba1a1a]" aria-hidden="true" />
                    {error}
                </p>
            ) : (
                help && <p className="mt-1.5 text-xs font-medium text-[#81788a]">{help}</p>
            )}
        </div>
    );
}

const TIPO_ENVIO = 'envio';
const TIPO_RETIRO = 'retiro';

/* ─── Resumen lateral ──────────────────────────────────────────────────────── */
function CheckoutSummary({
    items,
    subtotal,
    envioGratisPorCombo,
    hayComboConEnvioGratis,
    codigoAplicado,
    descuentoInfo,
    montoDescuento,
    totalConDescuento,
    validandoCodigo,
    onAplicarCodigo,
    onQuitarCodigo,
    codigoDescuentoError,
}) {
    return (
        <aside className="relative overflow-hidden rounded-[2rem] border border-black/[0.06] bg-white p-5 shadow-[0_24px_55px_-38px_rgba(28,27,27,0.55)] sm:p-6 lg:p-7">
            <div className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full border-[36px] border-[#6000ca]/[0.035]" />
            <p className="relative mb-2 text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#6000ca]">
                Tu compra
            </p>
            <h2 className="relative mb-6 text-2xl font-black leading-tight tracking-tight text-[#1c1b1b] lg:text-[2rem]">
                Resumen
            </h2>

            {/* OJO: el envío gratis se evalúa sobre el subtotal bruto, nunca sobre el
                total con descuento — mismo criterio que Carrito.jsx. */}
            <div className="relative mb-6">
                <BarraEnvioGratis subtotal={subtotal} porCombo={envioGratisPorCombo} avisoCombo={hayComboConEnvioGratis} />
            </div>

            <div className="relative">
                <CodigoDescuentoBlock
                    codigoAplicado={codigoAplicado}
                    descuentoInfo={descuentoInfo}
                    montoDescuento={montoDescuento}
                    validando={validandoCodigo}
                    onAplicar={onAplicarCodigo}
                    onQuitar={onQuitarCodigo}
                />
            </div>

            <div className="relative mb-6 space-y-3">
                {items.map((item) => (
                    <div key={item.lineKey} className="flex items-center gap-3 rounded-[1.25rem] border border-black/[0.05] bg-[#fcfbfd] p-2.5">
                        <div className="h-16 w-16 flex-shrink-0 overflow-hidden rounded-2xl border border-black/[0.05] bg-white">
                            {item.imagen ? (
                                <img
                                    src={`/${item.imagen}`}
                                    alt={item.titulo}
                                    className="h-full w-full object-contain p-2"
                                />
                            ) : (
                                <div className="flex h-full w-full items-center justify-center">
                                    <span className="flex h-9 w-9 select-none items-center justify-center rounded-full border border-[#6000ca]/10 bg-white/75 text-lg font-black text-[#6000ca]/20">
                                        {item.titulo?.charAt(0).toUpperCase()}
                                    </span>
                                </div>
                            )}
                        </div>
                        <div className="min-w-0 flex-1">
                            <p className="line-clamp-2 text-xs font-extrabold leading-snug text-[#1c1b1b]">
                                {item.titulo}
                                {item.tipo === 'combo' && (
                                    <span className="ml-1.5 inline-flex items-center rounded-full bg-[#6000ca]/10 px-1.5 py-0.5 align-middle text-[9px] font-extrabold uppercase tracking-wide text-[#6000ca]">
                                        Combo
                                    </span>
                                )}
                            </p>
                            {item.tipo === 'combo' && <ComboLineaDetalle item={item} compact envioGratisAplica={envioGratisPorCombo} className="mt-1" />}
                            <p className="mt-1 text-[10px] font-medium text-[#81788a]">
                                {item.cantidad} × {formatPrice(item.precioUnitario)}
                            </p>
                        </div>
                        <span className="flex-shrink-0 text-xs font-black text-[#6000ca]">
                            {formatPrice(item.subtotalItem)}
                        </span>
                    </div>
                ))}
            </div>

            <div className="relative mb-5 space-y-2 text-sm">
                <div className="flex items-center justify-between gap-4">
                    <span className="font-medium text-[#81788a]">Subtotal</span>
                    <span className="font-extrabold text-[#1c1b1b]">{formatPrice(subtotal)}</span>
                </div>
                {codigoAplicado && (
                    <div className="flex items-center justify-between gap-4">
                        <span className="font-medium text-[#81788a]">
                            Descuento <span className="text-[#4b4356]">({codigoAplicado})</span>
                        </span>
                        <span className="font-extrabold text-[#1c8a4c]">-{formatPrice(montoDescuento)}</span>
                    </div>
                )}
            </div>

            {codigoDescuentoError && (
                <div role="alert" className="relative mb-5 rounded-[1.25rem] border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-[#ba1a1a]">
                    {codigoDescuentoError}
                </div>
            )}

            <div className="relative mb-5 rounded-[1.5rem] border border-[#6000ca]/10 bg-[#f7f4fa] p-5">
                <div className="flex items-end justify-between gap-4">
                    <div>
                        <p className="mb-1 text-[9px] font-extrabold uppercase tracking-[0.14em] text-[#4b4356]">Total</p>
                    </div>
                    <span className="text-[clamp(1.8rem,7vw,2.35rem)] font-black leading-none tracking-[-0.04em] text-[#6000ca]">
                        {formatPrice(totalConDescuento)}
                    </span>
                </div>
                <InfoCuotas total={totalConDescuento} className="mt-3 border-t border-[#6000ca]/10 pt-3" />
            </div>

            <Link
                href={route('carrito.index')}
                className="relative flex w-full items-center justify-center gap-2 rounded-full border-2 border-[#6000ca] bg-white px-5 py-3 text-xs font-extrabold uppercase tracking-[0.07em] text-[#6000ca] transition-all hover:bg-[#6000ca] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6000ca] focus-visible:ring-offset-2 active:scale-[0.98]"
            >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.25} aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 12H5m5 5-5-5 5-5" />
                </svg>
                Volver al carrito
            </Link>
        </aside>
    );
}


/* ─── Página principal ─────────────────────────────────────────────────────── */
const ESTADO_INICIAL_ERRORES = {};

export default function Checkout({ canLogin }) {
    const PROVINCIAS = provinciasDelCheckout();
    // Para retirar: solo las sucursales activas.
    const oficinas = getSucursalesActivas();
    const {
        items,
        subtotal,
        clearCart,
        hayItemsSinStock,
        envioGratisPorCombo,
        hayComboConEnvioGratis,
        codigoAplicado,
        descuentoInfo,
        montoDescuento,
        totalConDescuento,
        validandoCodigo,
        aplicarCodigoDescuento,
        quitarCodigoDescuento,
        revisarStock,
    } = useCart();

    // Igual criterio que BarraEnvioGratis: montoMinimo <= 0 significa que la feature
    // está desactivada desde el admin, y el envío gratis se evalúa sobre el subtotal
    // bruto (nunca sobre el total con descuento).
    const { configuracionEnvio } = usePage().props;
    const montoMinimoEnvioGratis = configuracionEnvio?.montoMinimo ?? 0;
    // Por monto (lo configura el admin). El envío gratis de un combo es aparte: vale solo si el
    // carrito es únicamente ese combo (envioGratisPorCombo, ver lib/envioGratis).
    const envioGratisPorMonto = montoMinimoEnvioGratis > 0 && subtotal >= montoMinimoEnvioGratis;

    // Lo que este dispositivo recuerda de la última compra (ver lib/clienteGuardado). Se lee una sola vez.
    const [guardado, setGuardado] = useState(() => leerClienteGuardado());
    const [tipo, setTipo] = useState(guardado?.tipo === TIPO_RETIRO ? TIPO_RETIRO : TIPO_ENVIO);
    const [form, setForm] = useState({
        nombre: guardado?.nombre ?? '',
        telefono: guardado?.telefono ?? '',
        provincia: PROVINCIAS.includes(guardado?.provincia) ? guardado.provincia : '',
        observaciones: '',
    });
    // Retiro: la oficina donde retira (define la sucursal, el punto y el WhatsApp destino).
    const [oficinaId, setOficinaId] = useState(
        oficinas.some((s) => s.id === guardado?.oficina) ? guardado.oficina : ''
    );
    const [notaAbierta, setNotaAbierta] = useState(false);
    const [resumenAbierto, setResumenAbierto] = useState(false);

    // Al entrar al checkout se pide el stock actual de cada línea: ajusta cantidades y marca lo agotado antes de enviar el pedido.
    useEffect(() => {
        revisarStock();
    }, []);

    // Meta Pixel: una vez al entrar al checkout con el carrito cargado (el carrito se
    // lee sincrónico de localStorage, así que `items` ya está completo en el primer render).
    // `value` = subtotal menos descuento (totalConDescuento): el mismo criterio que el Purchase de
    // ConfirmacionPedido (que usa el `total` del pedido en el servidor), para que ambos coincidan.
    useEffect(() => {
        if (items.length === 0) return;
        track('InitiateCheckout', {
            content_ids: [...new Set(items.map(cartItemContentId))],
            content_type: 'product',
            value: Number(totalConDescuento),
            currency: CURRENCY,
            num_items: items.reduce((acc, item) => acc + item.cantidad, 0),
        });
    }, []);

    const [errors, setErrors] = useState(ESTADO_INICIAL_ERRORES);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [apiError, setApiError] = useState(null);
    // El Sistema Central no respondió y el pedido NO se creó (11.3): se muestra un aviso amable con el botón de WhatsApp
    // y el carrito armado en el texto. El carrito se conserva.
    const [centralNoDisponible, setCentralNoDisponible] = useState(null);
    const [codigoDescuentoError, setCodigoDescuentoError] = useState(null);

    // Envío: la sucursal que te atiende la define la provincia según la asignación que configura el admin (sucursalSugeridaId);
    // el cliente no la elige y el servidor la vuelve a calcular. Retiro: elige la oficina.
    const sucursalId = sucursalSugeridaId(form.provincia);

    const esRetiro = tipo === TIPO_RETIRO;
    // A qué sucursal va el pedido (y su WhatsApp): la oficina en un retiro, la que te atiende en un envío.
    const destinoId = esRetiro ? oficinaId : sucursalId;
    const destino = destinoId ? getSucursal(destinoId) : null;

    const update = (field) => (e) => {
        const valor = e.target.value;
        setForm((prev) => ({ ...prev, [field]: valor }));
        if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
    };

    const elegirTipo = (nuevo) => {
        setTipo(nuevo);
        setErrors(ESTADO_INICIAL_ERRORES);
    };

    const validate = () => {
        const e = {};
        if (form.nombre.trim().length < 2) e.nombre = 'Escribí tu nombre y apellido';
        if (form.telefono.replace(/\D/g, '').length < 8) e.telefono = 'Ingresá un teléfono con al menos 8 dígitos (con característica)';
        if (esRetiro) {
            if (!oficinaId) e.oficina = 'Elegí la oficina donde retirás';
        } else if (!form.provincia) {
            e.provincia = 'Seleccioná tu provincia';
        }
        return e;
    };

    // Shape compartido con ConfirmacionPedido.jsx (ver resources/js/lib/whatsapp.js). `numero` es el N° de pedido que devolvió el
    // servidor; antes del POST (o si el central no responde) no existe y el mensaje no lo menciona.
    const pedidoParaMensaje = (numero = null) => ({
        numero,
        entrega: { tipo, oficina: esRetiro && destino ? destino.nombre : null },
        cliente: {
            nombre: form.nombre.trim(),
            telefono: form.telefono.trim(),
            provincia: esRetiro ? null : form.provincia,
        },
        observaciones: form.observaciones.trim() || null,
        items: items.map((item) =>
            item.tipo === 'combo'
                ? {
                      combo_id: item.combo_id,
                      titulo: item.titulo,
                      cantidad: item.cantidad,
                      subtotalItem: item.subtotalItem,
                      componentes: itemsIncluidosCombo(item),
                      envioGratis: envioGratisPorCombo && Boolean(item.combo?.envio_gratis),
                  }
                : {
                      producto_id: item.producto_id,
                      titulo: item.titulo,
                      cantidad: item.cantidad,
                      subtotalItem: item.subtotalItem,
                      variante: item.variante ? { nombre: item.variante.nombre } : null,
                      colorPersonalizadoTexto: item.colorPersonalizadoTexto || null,
                      addons: item.addons.map((addon) => ({
                          nombre: addon.nombre,
                          texto_personalizado: addon.texto_personalizado,
                      })),
                  }
        ),
        subtotal,
        codigoDescuento: codigoAplicado,
        montoDescuento,
        total: totalConDescuento,
        envioGratis: { alcanzado: envioGratisPorMonto, porCombo: envioGratisPorCombo, montoMinimo: montoMinimoEnvioGratis },
    });

    // El botón de enviar puede estar en la barra fija del pie: si el pedido falla, se lleva al cliente al aviso.
    useEffect(() => {
        if (apiError || centralNoDisponible) {
            document.querySelector('[data-checkout-alerta]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }, [apiError, centralNoDisponible]);

    const irAlPrimerError = () => {
        const primero = document.querySelector('[data-field-error]');
        primero?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        const validationErrors = validate();
        if (Object.keys(validationErrors).length > 0) {
            setErrors(validationErrors);
            // Espera al render con los errores para que el selector encuentre el primer campo marcado.
            setTimeout(irAlPrimerError, 0);
            return;
        }
        if (items.length === 0 || hayItemsSinStock) return;
        setErrors(ESTADO_INICIAL_ERRORES);
        setApiError(null);
        setCentralNoDisponible(null);
        setCodigoDescuentoError(null);

        // Mensaje sin N° de pedido: es el que se ofrece si el central no responde y el pedido no llega a crearse.
        const mensajeSinNumero = buildOrderMessage(pedidoParaMensaje(null));

        setIsSubmitting(true);
        let respuesta;
        try {
            respuesta = await axios.post(route('checkout.store'), {
                tipo_entrega: tipo,
                cliente_nombre: form.nombre.trim(),
                cliente_telefono: form.telefono.trim(),
                ...(esRetiro ? {} : { cliente_provincia: form.provincia }),
                observaciones: form.observaciones.trim(),
                sucursal: destinoId,
                codigo_descuento: codigoAplicado,
                items: items
                    .filter((item) => item.tipo !== 'combo')
                    .map((item) => ({
                        producto_id: item.producto_id,
                        cantidad: item.cantidad,
                        variante_id: item.varianteId,
                        color_personalizado_texto: item.colorPersonalizadoTexto || null,
                        addons: item.addons.map((addon) => ({
                            addon_id: addon.addon_id,
                            texto_personalizado: addon.texto_personalizado,
                        })),
                    })),
                combos: items
                    .filter((item) => item.tipo === 'combo')
                    .map((item) => ({
                        combo_id: item.combo_id,
                        cantidad: item.cantidad,
                        selecciones: (item.selecciones || []).map((s) => ({
                            combo_producto_id: s.comboItemId,
                            variante_id: s.varianteId,
                        })),
                    })),
            });
        } catch (error) {
            setIsSubmitting(false);
            // El backend devuelve 422 con errors: {"stock.{producto_id}": ["mensaje"]} cuando
            // no alcanza el stock (chequeo optimista al armar el pedido, o la condición de
            // carrera real si cambió justo entre que el usuario armó el carrito y confirmó —
            // ver Fase 3/StockService). Mostramos ese mensaje específico en vez del genérico,
            // porque le dice al usuario exactamente qué producto ajustar y a cuánto.
            const erroresBackend = error.response?.data?.errors;
            const mensajesStock = erroresBackend
                ? Object.entries(erroresBackend)
                      .filter(([campo]) => campo.startsWith('stock.'))
                      .flatMap(([, mensajes]) => mensajes)
                : [];

            // Errores de los campos del formulario (el servidor valida lo mismo que el front, por si algo cambió).
            const erroresDeCampos = {};
            if (erroresBackend?.cliente_nombre) erroresDeCampos.nombre = erroresBackend.cliente_nombre[0];
            if (erroresBackend?.cliente_telefono) erroresDeCampos.telefono = erroresBackend.cliente_telefono[0];
            if (erroresBackend?.cliente_provincia) erroresDeCampos.provincia = erroresBackend.cliente_provincia[0];
            if (erroresBackend?.sucursal) erroresDeCampos.oficina = erroresBackend.sucursal[0];
            if (Object.keys(erroresDeCampos).length > 0) {
                setErrors(erroresDeCampos);
                setTimeout(irAlPrimerError, 0);
                return;
            }

            // El código pudo invalidarse (vencer, agotar su límite de usos) entre que se
            // aplicó en el carrito y que se confirmó el pedido — resolverParaCheckout()
            // lo revalida con lock y devuelve 422 sobre este campo (Fase 4). Se muestra
            // aparte, junto al resumen, en vez de mezclado con errores de stock.
            const mensajesCodigo = erroresBackend?.codigo_descuento ?? null;
            if (mensajesCodigo) {
                setCodigoDescuentoError(mensajesCodigo.join(' '));
                setResumenAbierto(true);
            }

            // 503: el Sistema Central no respondió (caído, timeout o circuito abierto). No se creó el pedido y no se
            // vende sin reservar el stock: se ofrece seguir por WhatsApp con el carrito ya armado en el mensaje.
            if (error.response?.status === 503 && error.response?.data?.central_no_disponible) {
                setCentralNoDisponible({ mensaje: error.response.data.message, whatsapp: mensajeSinNumero });
                return;
            }

            // 409: el mismo pedido ya se está procesando (doble clic).
            if (error.response?.status === 409 && error.response?.data?.message) {
                setApiError(error.response.data.message);
                return;
            }

            // 429: demasiados intentos seguidos desde esta conexión (throttle del checkout).
            // No es un error del pedido: se le pide esperar y reintentar.
            if (error.response?.status === 429) {
                setApiError('Esperá un momento y probá de nuevo.');
                return;
            }

            // Mensaje general del servidor (p. ej. un producto que el Central no puede vender): campo `pedido`.
            const mensajesPedido = erroresBackend?.pedido ?? [];

            setApiError(
                mensajesStock.length > 0
                    ? mensajesStock
                    : mensajesPedido.length > 0
                        ? mensajesPedido
                        : mensajesCodigo
                            ? null
                            : 'No pudimos registrar tu pedido. Por favor, intentá de nuevo en unos instantes.'
            );
            return;
        }

        const sucursal = getSucursal(destinoId);
        const pedido = pedidoParaMensaje(respuesta.data.id);
        const mensaje = buildOrderMessage(pedido);

        // El mensaje completo (con nombre y teléfono) queda solo en memoria. En sessionStorage va lo que la confirmación necesita
        // para el Purchase del Pixel y para un reenvío tras recargar, SIN datos personales (ni cliente ni observaciones).
        recordarMensaje(mensaje);
        const { cliente: _cliente, observaciones: _observaciones, ...pedidoSinDatosPersonales } = pedido;
        try {
            sessionStorage.setItem('chisperio_last_order', JSON.stringify(pedidoSinDatosPersonales));
            // id y total confirmados por el servidor: ConfirmacionPedido los usa para el
            // Purchase del Meta Pixel (una sola vez por pedido).
            sessionStorage.setItem(
                'chisperio_last_order_ref',
                JSON.stringify({ id: respuesta.data.id, total: respuesta.data.total })
            );
            // La sucursal elegida viaja a la pantalla de confirmación para que su
            // botón "Enviar por WhatsApp" abra el mismo número sin volver a preguntar.
            sessionStorage.setItem('chisperio_last_sucursal', sucursal.id);
        } catch {
            // Sin sessionStorage: la confirmación igual funciona (solo pierde el reenvío tras recargar).
        }

        // Para la próxima compra: nombre, teléfono, provincia u oficina y tipo de entrega, solo en este dispositivo.
        guardarCliente({
            tipo,
            nombre: form.nombre.trim(),
            telefono: form.telefono.trim(),
            provincia: esRetiro ? guardado?.provincia ?? '' : form.provincia,
            oficina: esRetiro ? oficinaId : guardado?.oficina ?? '',
        });

        // Intento de apertura directa: en mobile (deep link nativo) funciona
        // siempre; en desktop el navegador puede bloquear el window.open por no
        // ser un gesto directo — para ese caso está el botón de reenvío en la
        // pantalla de confirmación.
        abrirWhatsApp(sucursal.numero, mensaje);
        clearCart();
        quitarCodigoDescuento();
        router.visit(route('confirmacion.index'));
    };

    const olvidarMisDatos = () => {
        borrarClienteGuardado();
        setGuardado(null);
        setTipo(TIPO_ENVIO);
        setForm({ nombre: '', telefono: '', provincia: '', observaciones: '' });
        setOficinaId('');
        setErrors(ESTADO_INICIAL_ERRORES);
    };

    const ic = (field) =>
        `${inputBase} ${errors[field] ? 'border-[#ba1a1a] bg-red-50/40' : 'border-black/[0.08]'}`;

    return (
        <div className="min-h-screen overflow-hidden bg-[#fcf9f8] text-[#1c1b1b] antialiased">
            <Head title="Finalizar pedido" />
            <LandingHeader canLogin={canLogin} />

            <main className="relative pb-10 md:pb-24">
                <div className="pointer-events-none absolute -left-52 top-16 h-[30rem] w-[30rem] rounded-full bg-[#6000ca]/[0.035] blur-3xl" />
                <div className="pointer-events-none absolute -right-40 top-[36rem] h-[26rem] w-[26rem] rounded-full bg-[#FF00D4]/[0.025] blur-3xl" />

                <div className="relative w-full px-3 pt-6 sm:px-4 md:pt-12">
                <header className="mb-5 flex flex-col gap-4 md:mb-12 md:gap-6 lg:flex-row lg:items-end lg:justify-between">
                    <div className="max-w-3xl">
                        <p className="mb-2 text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#6000ca] md:mb-3">
                            Último paso
                        </p>
                        <h1 className="text-[clamp(2rem,9vw,5.25rem)] font-black uppercase leading-[0.92] tracking-[-0.055em] text-[#1c1b1b]">
                            Finalizá tu <span className="text-[#6000ca]">pedido</span>
                        </h1>
                        <p className="mt-3 max-w-xl text-sm font-medium leading-relaxed text-[#4b4356] md:mt-4 md:text-base">
                            Solo necesitamos unos datos para armar tu pedido. Lo coordinamos por WhatsApp.
                        </p>
                    </div>

                    <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center lg:flex-col lg:items-end">
                        <Link
                            href={route('carrito.index')}
                            className="hidden h-11 flex-shrink-0 items-center gap-2 rounded-full border border-[#6000ca]/15 bg-white px-4 text-[10px] font-extrabold uppercase tracking-[0.07em] text-[#6000ca] shadow-sm transition-all hover:border-[#6000ca] hover:bg-[#6000ca] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6000ca] focus-visible:ring-offset-2 active:scale-95 sm:inline-flex"
                        >
                            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.25} aria-hidden="true">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M19 12H5m5 5-5-5 5-5" />
                            </svg>
                            Volver al carrito
                        </Link>

                        <nav aria-label="Progreso de compra" className="flex items-center rounded-full border border-black/[0.06] bg-white p-1.5 shadow-sm">
                            <span className="px-3 text-[9px] font-extrabold uppercase tracking-[0.08em] text-[#6000ca]">
                                1. Carrito
                            </span>
                            <span className="flex h-8 items-center rounded-full bg-[#6000ca] px-3 text-[9px] font-extrabold uppercase tracking-[0.08em] text-white">
                                2. Datos
                            </span>
                            <span className="px-3 text-[9px] font-extrabold uppercase tracking-[0.08em] text-[#81788a]">
                                3. Confirmación
                            </span>
                        </nav>
                    </div>
                </header>

                <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12 lg:gap-8 xl:gap-10">

                    {/* ── Formulario ── */}
                    <div className="order-2 lg:order-1 lg:col-span-8">
                        <form id="form-checkout" onSubmit={handleSubmit} noValidate aria-label="Datos para finalizar el pedido">
                            <div className="rounded-[2rem] border border-black/[0.06] bg-white p-5 shadow-[0_24px_55px_-40px_rgba(28,27,27,0.5)] sm:p-6 md:p-8 lg:p-9">

                                {/* Envío / Retiro */}
                                <p id="tipo-entrega-titulo" className="mb-3 text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#6000ca]">
                                    ¿Cómo lo recibís?
                                </p>
                                <div role="radiogroup" aria-labelledby="tipo-entrega-titulo" className="mb-7 grid grid-cols-2 gap-3">
                                    {[
                                        { id: TIPO_ENVIO, titulo: 'Envío', detalle: 'A sucursal de correo' },
                                        { id: TIPO_RETIRO, titulo: 'Retiro en oficina', detalle: oficinas.map((o) => o.nombre).join(' o ') },
                                    ].map((opcion) => {
                                        const activa = tipo === opcion.id;
                                        return (
                                            <button
                                                key={opcion.id}
                                                type="button"
                                                role="radio"
                                                aria-checked={activa}
                                                onClick={() => elegirTipo(opcion.id)}
                                                className={`flex min-h-[4rem] flex-col items-start justify-center gap-0.5 rounded-2xl border-2 px-4 py-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6000ca] focus-visible:ring-offset-2 ${
                                                    activa
                                                        ? 'border-[#6000ca] bg-[#6000ca]/[0.04]'
                                                        : 'border-black/[0.08] bg-[#fcfbfd] hover:border-[#6000ca]/40'
                                                }`}
                                            >
                                                <span className="text-sm font-black uppercase tracking-tight text-[#1c1b1b]">{opcion.titulo}</span>
                                                <span className="text-xs font-medium text-[#81788a]">{opcion.detalle}</span>
                                            </button>
                                        );
                                    })}
                                </div>

                                <div className="space-y-5">
                                    <FormField label="Nombre y apellido" htmlFor="nombre" required error={errors.nombre} help="Como figura en tu DNI">
                                        <input
                                            id="nombre"
                                            name="name"
                                            type="text"
                                            autoComplete="name"
                                            autoCapitalize="words"
                                            enterKeyHint="next"
                                            placeholder="Ana Pérez"
                                            value={form.nombre}
                                            onChange={update('nombre')}
                                            aria-invalid={Boolean(errors.nombre)}
                                            className={ic('nombre')}
                                        />
                                    </FormField>

                                    <FormField label="WhatsApp o teléfono" htmlFor="telefono" required error={errors.telefono} help="Con característica, sin 0 ni 15">
                                        <input
                                            id="telefono"
                                            name="tel"
                                            type="tel"
                                            inputMode="tel"
                                            autoComplete="tel"
                                            enterKeyHint={esRetiro ? 'done' : 'next'}
                                            placeholder="11 2345-6789"
                                            value={form.telefono}
                                            onChange={update('telefono')}
                                            aria-invalid={Boolean(errors.telefono)}
                                            className={ic('telefono')}
                                        />
                                    </FormField>

                                    {!esRetiro && (
                                        <div>
                                            <FormField label="Provincia" htmlFor="provincia" required error={errors.provincia}>
                                                <select
                                                    id="provincia"
                                                    name="provincia"
                                                    autoComplete="address-level1"
                                                    value={form.provincia}
                                                    onChange={update('provincia')}
                                                    aria-invalid={Boolean(errors.provincia)}
                                                    className={`${ic('provincia')} cursor-pointer`}
                                                >
                                                    <option value="" disabled>
                                                        Seleccioná tu provincia
                                                    </option>
                                                    {PROVINCIAS.map((p) => (
                                                        <option key={p} value={p}>
                                                            {p}
                                                        </option>
                                                    ))}
                                                </select>
                                            </FormField>

                                            {/* Qué sucursal te atiende (define el WhatsApp y el punto): la asigna la provincia, no se elige */}
                                            <div className="mt-3 text-sm font-medium text-[#4b4356]" aria-live="polite">
                                                {form.provincia ? (
                                                    <>
                                                        Te atiende{' '}
                                                        <span className="font-extrabold text-[#6000ca]">{getSucursal(sucursalId).nombre}</span>
                                                    </>
                                                ) : (
                                                    <span className="text-[#81788a]">Elegí tu provincia y te decimos qué sucursal te atiende.</span>
                                                )}
                                            </div>
                                        </div>
                                    )}

                                    {esRetiro && (
                                        <div data-field-error={errors.oficina ? 'true' : undefined}>
                                            <p id="oficina-titulo" className="mb-2 block text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#4b4356]">
                                                Oficina donde retirás<span className="ml-1 text-[#FF00D4]">*</span>
                                            </p>
                                            <div role="radiogroup" aria-labelledby="oficina-titulo" className="grid grid-cols-2 gap-3">
                                                {oficinas.map((sucursal) => {
                                                    const activa = sucursal.id === oficinaId;
                                                    return (
                                                        <button
                                                            key={sucursal.id}
                                                            type="button"
                                                            role="radio"
                                                            aria-checked={activa}
                                                            onClick={() => {
                                                                setOficinaId(sucursal.id);
                                                                if (errors.oficina) setErrors((prev) => ({ ...prev, oficina: undefined }));
                                                            }}
                                                            className={`min-h-[3.25rem] rounded-2xl border-2 px-4 py-3 text-left text-sm font-black uppercase tracking-tight transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6000ca] focus-visible:ring-offset-2 ${
                                                                activa
                                                                    ? 'border-[#6000ca] bg-[#6000ca]/[0.04]'
                                                                    : errors.oficina
                                                                        ? 'border-[#ba1a1a] bg-red-50/40'
                                                                        : 'border-black/[0.08] bg-[#fcfbfd] hover:border-[#6000ca]/40'
                                                            }`}
                                                        >
                                                            {sucursal.nombre}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                            {errors.oficina ? (
                                                <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-[#ba1a1a]">
                                                    <span className="h-1.5 w-1.5 rounded-full bg-[#ba1a1a]" aria-hidden="true" />
                                                    {errors.oficina}
                                                </p>
                                            ) : (
                                                <p className="mt-1.5 text-xs font-medium text-[#81788a]">
                                                    Te escribimos por WhatsApp cuando esté listo para retirar.
                                                </p>
                                            )}
                                        </div>
                                    )}

                                    {/* Nota opcional, plegada */}
                                    <div>
                                        {notaAbierta || form.observaciones ? (
                                            <FormField label="Nota (opcional)" htmlFor="observaciones">
                                                <textarea
                                                    id="observaciones"
                                                    name="observaciones"
                                                    placeholder="Horarios, color a elección, lo que quieras avisarnos…"
                                                    value={form.observaciones}
                                                    onChange={update('observaciones')}
                                                    rows={3}
                                                    className={`${inputBase} h-auto min-h-[6rem] resize-none border-black/[0.08] py-3.5`}
                                                />
                                            </FormField>
                                        ) : (
                                            <button
                                                type="button"
                                                onClick={() => setNotaAbierta(true)}
                                                className="inline-flex min-h-[2.75rem] items-center gap-1.5 text-sm font-bold text-[#6000ca] underline underline-offset-2 hover:text-[#4f00a8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6000ca]"
                                            >
                                                + Agregar una nota
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {guardado && (
                                    <p className="mt-5 text-xs font-medium text-[#81788a]">
                                        Recordamos tus datos en este dispositivo.{' '}
                                        <button
                                            type="button"
                                            onClick={olvidarMisDatos}
                                            className="font-bold text-[#6000ca] underline underline-offset-2 hover:text-[#4f00a8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6000ca]"
                                        >
                                            No soy yo · borrar mis datos
                                        </button>
                                    </p>
                                )}

                                <div className="mt-7">
                                    {/* El Sistema Central no respondió: el pedido no se creó (11.3) */}
                                    {centralNoDisponible && (
                                        <div role="alert" data-checkout-alerta className="mb-4 rounded-[1.25rem] border border-amber-200 bg-amber-50 px-4 py-4 text-sm font-semibold text-amber-900">
                                            <p>{centralNoDisponible.mensaje}</p>
                                            <button
                                                type="button"
                                                onClick={() => abrirWhatsApp((destino ?? getSucursal(sucursalId)).numero, centralNoDisponible.whatsapp)}
                                                className="mt-3 inline-flex h-11 items-center gap-2 rounded-full bg-[#25D366] px-5 text-xs font-extrabold uppercase tracking-[0.07em] text-white transition-all hover:bg-[#1ebe5b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#25D366] focus-visible:ring-offset-2 active:scale-95"
                                            >
                                                Escribinos por WhatsApp
                                            </button>
                                        </div>
                                    )}

                                    {/* Error de envío */}
                                    {apiError && (
                                        <div role="alert" data-checkout-alerta className="mb-4 rounded-[1.25rem] border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-[#ba1a1a]">
                                            {Array.isArray(apiError) ? (
                                                <ul className="list-disc space-y-1 pl-4">
                                                    {apiError.map((mensaje, i) => (
                                                        <li key={i}>{mensaje}</li>
                                                    ))}
                                                </ul>
                                            ) : (
                                                apiError
                                            )}
                                        </div>
                                    )}

                                    {/* Items sin stock: no dejamos ni intentar el envío (ver Carrito.jsx, mismo bloqueo) */}
                                    {hayItemsSinStock && (
                                        <p role="alert" className="mb-4 rounded-[1.25rem] border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-[#ba1a1a]">
                                            Tenés productos sin stock en el carrito.{' '}
                                            <Link href={route('carrito.index')} className="underline underline-offset-2">
                                                Volvé al carrito
                                            </Link>{' '}
                                            para quitarlos y poder continuar.
                                        </p>
                                    )}

                                    {/* Botón submit (en mobile lo reemplaza la barra fija del pie, que muestra el total) */}
                                    <button
                                        type="submit"
                                        disabled={items.length === 0 || isSubmitting || hayItemsSinStock}
                                        className="hidden h-14 w-full lg:flex items-center justify-center gap-3 rounded-full bg-[#6000ca] px-6 text-xs font-extrabold uppercase tracking-[0.07em] text-white shadow-[0_14px_28px_-14px_rgba(96,0,202,0.85)] transition-all hover:bg-[#4f00a8] hover:shadow-[0_18px_34px_-15px_rgba(96,0,202,0.95)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6000ca] focus-visible:ring-offset-2 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100 motion-reduce:transform-none"
                                    >
                                        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                            <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
                                        </svg>
                                        {isSubmitting ? 'Enviando pedido…' : 'Enviar pedido por WhatsApp'}
                                        {!isSubmitting && <ArrowIcon />}
                                    </button>
                                    {!esRetiro && (
                                        <p className="mt-3 text-center text-xs font-medium leading-relaxed text-[#81788a]">
                                            Después te pedimos DNI y datos de entrega por el chat.
                                        </p>
                                    )}
                                    <Link
                                        href={route('carrito.index')}
                                        className="mt-2 flex min-h-[2.75rem] items-center justify-center text-sm font-bold text-[#6000ca] underline underline-offset-2 lg:hidden"
                                    >
                                        Volver al carrito
                                    </Link>
                                </div>
                            </div>
                        </form>
                    </div>

                    {/* ── Resumen (en mobile, plegado: cupón, forma de pago y detalle adentro) ── */}
                    <div className="order-1 lg:order-2 lg:col-span-4">
                        <div className="lg:sticky lg:top-28">
                            <button
                                type="button"
                                onClick={() => setResumenAbierto((abierto) => !abierto)}
                                aria-expanded={resumenAbierto}
                                aria-controls="resumen-del-pedido"
                                className="flex min-h-[3.25rem] w-full items-center justify-between gap-3 rounded-2xl border border-black/[0.06] bg-white px-4 text-left shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6000ca] lg:hidden"
                            >
                                <span className="text-sm font-extrabold text-[#6000ca]">
                                    {resumenAbierto ? 'Ocultar resumen' : 'Ver resumen'} · {formatPrice(totalConDescuento)}
                                </span>
                                <svg
                                    className={`h-4 w-4 text-[#6000ca] transition-transform ${resumenAbierto ? 'rotate-180' : ''}`}
                                    fill="none"
                                    viewBox="0 0 24 24"
                                    stroke="currentColor"
                                    strokeWidth={2.25}
                                    aria-hidden="true"
                                >
                                    <path strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6" />
                                </svg>
                            </button>
                            <div id="resumen-del-pedido" className={`${resumenAbierto ? 'mt-4 block' : 'hidden'} lg:mt-0 lg:block`}>
                                <CheckoutSummary
                                    items={items}
                                    envioGratisPorCombo={envioGratisPorCombo}
                                    hayComboConEnvioGratis={hayComboConEnvioGratis}
                                    subtotal={subtotal}
                                    codigoAplicado={codigoAplicado}
                                    descuentoInfo={descuentoInfo}
                                    montoDescuento={montoDescuento}
                                    totalConDescuento={totalConDescuento}
                                    validandoCodigo={validandoCodigo}
                                    onAplicarCodigo={aplicarCodigoDescuento}
                                    onQuitarCodigo={quitarCodigoDescuento}
                                    codigoDescuentoError={codigoDescuentoError}
                                />
                            </div>
                        </div>
                    </div>

                </div>
                </div>
            </main>

            <LandingFooter />

            {ESPACIO_BARRA_CTA_MOVIL}
            <BarraCtaMovil
                total={totalConDescuento}
                nota={hayItemsSinStock ? 'Tenés productos sin stock: volvé al carrito y sacalos para continuar.' : null}
            >
                <button
                    type="submit"
                    form="form-checkout"
                    disabled={items.length === 0 || isSubmitting || hayItemsSinStock}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#6000ca] px-3 text-xs font-extrabold uppercase tracking-[0.06em] text-white shadow-[0_14px_28px_-14px_rgba(96,0,202,0.85)] transition-all hover:bg-[#4f00a8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6000ca] focus-visible:ring-offset-2 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100"
                >
                    <svg className="h-4 w-4 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
                    </svg>
                    {isSubmitting ? 'Enviando…' : 'Enviar por WhatsApp'}
                </button>
            </BarraCtaMovil>
        </div>
    );
}
