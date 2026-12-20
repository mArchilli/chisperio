import { useEffect, useState } from 'react';
import { Head, Link, router, usePage } from '@inertiajs/react';
import axios from 'axios';
import { Check, ChevronDown, ChevronLeft, Store, Truck } from 'lucide-react';
import { useCart } from '@/Context/CartContext';
import LandingHeader from '@/Components/Landing/LandingHeader';
import LandingFooter from '@/Components/Landing/LandingFooter';
import BarraEnvioGratis from '@/Components/BarraEnvioGratis';
import CodigoDescuentoBlock from '@/Components/CodigoDescuentoBlock';
import InfoCuotas from '@/Components/InfoCuotas';
import {
    buildOrderMessage,
    abrirWhatsApp,
    abrirPestanaPrevia,
    cerrarPestanaPrevia,
    abreEnPestanaNueva,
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
    'h-[3.25rem] w-full rounded-md border bg-white px-4 text-base text-[#1c1b1b] placeholder:text-[#737373] transition-colors focus:border-[#6000ca] focus:outline-none focus:ring-2 focus:ring-[#6000ca]/20';

// `htmlFor` ata la etiqueta a su campo (id): hace falta para el autocompletado del navegador y para los lectores de pantalla.
function FormField({ label, htmlFor, required, error, help, children }) {
    return (
        <div data-field-error={error ? 'true' : undefined} className="min-w-0 scroll-mt-40">
            <label htmlFor={htmlFor} className="mb-2 block text-sm font-medium text-[#1c1b1b]">
                {label}
                {required && <span className="ml-1 text-[#737373]" aria-hidden="true">*</span>}
            </label>
            {children}
            {error ? (
                <p id={`${htmlFor}-error`} className="mt-2 text-sm text-[#ba1a1a]">
                    {error}
                </p>
            ) : (
                help && <p id={`${htmlFor}-help`} className="mt-2 text-xs leading-relaxed text-[#737373]">{help}</p>
            )}
        </div>
    );
}

const TIPO_ENVIO = 'envio';
const TIPO_RETIRO = 'retiro';

/* ─── Resumen lateral ──────────────────────────────────────────────────────── */
function DeliveryOption({ name, value, checked, onChange, icon: Icon, title, detail, invalid, describedBy }) {
    return (
        <label className={`relative flex min-h-[4.5rem] cursor-pointer items-center gap-3 rounded-lg border px-4 py-4 transition-colors sm:gap-4 ${checked ? 'border-[#6000ca] bg-[#6000ca]/[0.03] ring-1 ring-[#6000ca]' : invalid ? 'border-[#ba1a1a] bg-red-50/30' : 'border-black/15 bg-white hover:border-[#6000ca]/50'}`}>
            <input
                type="radio"
                name={name}
                value={value}
                checked={checked}
                onChange={onChange}
                required
                aria-invalid={Boolean(invalid)}
                aria-describedby={describedBy}
                className="h-5 w-5 shrink-0 cursor-pointer border-black/35 text-[#6000ca] focus:ring-[#6000ca] focus:ring-offset-2"
            />
            {Icon && <Icon className={`h-6 w-6 shrink-0 ${checked ? 'text-[#6000ca]' : 'text-[#737373]'}`} strokeWidth={1.5} aria-hidden="true" />}
            <span className="min-w-0">
                <span className="block text-sm font-medium leading-snug sm:text-base">{title}</span>
                {detail && <span className="mt-1 block text-xs leading-relaxed text-[#737373]">{detail}</span>}
            </span>
        </label>
    );
}

function CheckoutSubmitButton({ disabled, isSubmitting, mobile = false }) {
    return (
        <button
            type="submit"
            form="form-checkout"
            disabled={disabled}
            aria-busy={isSubmitting}
            className="flex min-h-[3.25rem] w-full items-center justify-center gap-2 rounded-md bg-[#128c4a] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0f753e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#128c4a] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-[#e5e5e5] disabled:text-[#737373]"
        >
            <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
            </svg>
            {isSubmitting ? 'Enviando pedido…' : mobile ? 'Enviar por WhatsApp' : 'Enviar pedido por WhatsApp'}
        </button>
    );
}

/* Aviso debajo del botón de confirmar: qué pasa al tocarlo. En escritorio WhatsApp se abre en una pestaña nueva. */
function CheckoutSubmitNota({ mobile = false }) {
    return (
        <p className={`text-center leading-snug text-[#525252] ${mobile ? 'mt-2 text-xs' : 'mt-3 text-sm'}`}>
            Al confirmar se abre WhatsApp{abreEnPestanaNueva() ? ' en una pestaña nueva' : ''} con tu pedido ya escrito. Solo tenés que tocar Enviar.
        </p>
    );
}

/* El resumen comparte cálculos y contenido con el carrito. Solo cambia su presentación. */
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
        <div className="rounded-xl border border-black/10 bg-white">
            <h2 className="border-b border-black/[0.08] px-5 py-5 text-lg font-semibold sm:px-6">Resumen de tu compra</h2>
            <div className="px-5 sm:px-6">
                <ul aria-label="Productos de tu pedido" className="max-h-72 divide-y divide-black/[0.06] overflow-y-auto overscroll-contain">
                    {items.map((item) => (
                        <li key={item.lineKey} className="flex items-start gap-3 py-4">
                            <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-md border border-black/[0.06] bg-white">
                                {item.imagen ? (
                                    <img src={`/${item.imagen}`} alt={item.titulo} className="h-full w-full object-contain p-1" />
                                ) : (
                                    <span className="text-xl font-semibold text-[#6000ca]/30" aria-hidden="true">{item.titulo?.charAt(0).toUpperCase()}</span>
                                )}
                            </div>
                            <div className="min-w-0 flex-1">
                                <p className="text-sm leading-snug">
                                    {item.titulo}
                                    {item.tipo === 'combo' && <span className="ml-1.5 rounded bg-[#6000ca]/[0.08] px-1.5 py-0.5 text-[10px] font-medium text-[#6000ca]">Combo</span>}
                                </p>
                                {item.tipo === 'combo' && <ComboLineaDetalle item={item} compact envioGratisAplica={envioGratisPorCombo} className="mt-1" />}
                                <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                                    <span className="text-xs text-[#737373]">{item.cantidad} × {formatPrice(item.precioUnitario)}</span>
                                    <span className="text-sm font-medium tabular-nums">{formatPrice(item.subtotalItem)}</span>
                                </div>
                            </div>
                        </li>
                    ))}
                </ul>

                {/* Se evalúa sobre el subtotal bruto, igual que en el carrito. */}
                <div className="empty:hidden [&>div]:mb-5">
                    <BarraEnvioGratis subtotal={subtotal} porCombo={envioGratisPorCombo} avisoCombo={hayComboConEnvioGratis} appearance="checkout" />
                </div>
                <div className="border-t border-black/[0.08] pt-5">
                    <CodigoDescuentoBlock
                        codigoAplicado={codigoAplicado}
                        descuentoInfo={descuentoInfo}
                        montoDescuento={montoDescuento}
                        validando={validandoCodigo}
                        onAplicar={onAplicarCodigo}
                        onQuitar={onQuitarCodigo}
                        appearance="checkout"
                    />
                </div>
                {codigoDescuentoError && <p role="alert" className="mb-4 rounded-md bg-red-50 p-3 text-sm text-[#ba1a1a]">{codigoDescuentoError}</p>}

                <dl className="space-y-3 pb-5 text-sm">
                    <div className="flex items-baseline justify-between gap-3">
                        <dt>Subtotal</dt><dd className="tabular-nums">{formatPrice(subtotal)}</dd>
                    </div>
                    {codigoAplicado && (
                        <div className="flex items-baseline justify-between gap-3 text-[#008744]">
                            <dt className="min-w-0 break-words">Descuento ({codigoAplicado})</dt>
                            <dd className="shrink-0 tabular-nums">-{formatPrice(montoDescuento)}</dd>
                        </div>
                    )}
                    <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-black/[0.08] pt-5">
                        <dt className="text-lg font-semibold">Total</dt>
                        <dd className="text-2xl font-semibold tracking-tight tabular-nums">{formatPrice(totalConDescuento)}</dd>
                    </div>
                </dl>
                <InfoCuotas total={totalConDescuento} compacto className="pb-4" />
                <Link href={route('carrito.index')} className="flex min-h-12 items-center justify-center gap-1 border-t border-black/[0.08] py-3 text-sm text-[#6000ca] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6000ca]">
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Volver al carrito
                </Link>
            </div>
        </div>
    );
}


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

    // En celular el resumen está plegado: un error del cupón debe quedar a la vista.
    useEffect(() => {
        if (codigoDescuentoError) {
            setResumenAbierto(true);
            setTimeout(() => document.getElementById('resumen-del-pedido')?.scrollIntoView({ block: 'center' }), 0);
        }
    }, [codigoDescuentoError]);

    const irAlPrimerError = () => {
        const primero = document.querySelector('[data-field-error]');
        primero?.querySelector('input, select, textarea, button')?.focus({ preventScroll: true });
        primero?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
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

        // Escritorio: la pestaña de WhatsApp se abre ACÁ, dentro del clic y antes del `await` (después de él, Safari y a veces
        // Chrome/Firefox la bloquean); al confirmar el servidor se le asigna la URL. En celular es `null` y todo sigue igual.
        const pestanaWhatsApp = abrirPestanaPrevia();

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
            // El pedido falló: la pestaña que se abrió de antemano ya no sirve.
            cerrarPestanaPrevia(pestanaWhatsApp);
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

        // A partir de acá el pedido YA está creado en el servidor: nada de lo que sigue puede impedir vaciar el carrito ni llevar al
        // cliente a la confirmación (donde está el botón de WhatsApp como respaldo). Por eso cada paso va protegido.
        let sucursal = null;
        let mensaje = null;
        try {
            sucursal = getSucursal(destinoId);
            const pedido = pedidoParaMensaje(respuesta.data.id);
            mensaje = buildOrderMessage(pedido);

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
                if (sucursal) sessionStorage.setItem('chisperio_last_sucursal', sucursal.id);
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
        } catch {
            // Sin mensaje la confirmación no ofrece el botón de WhatsApp, pero el pedido está registrado.
        }

        // Apertura directa. Móvil: deep link nativo (o wa.me en los navegadores internos de Instagram/Facebook), que funciona
        // aunque no nazca de un clic. Escritorio: se le asigna la URL a la pestaña que se abrió en el clic; si el navegador la
        // bloqueó (`null`), queda el botón de la pantalla de confirmación.
        try {
            if (!sucursal || !mensaje) throw new Error('sin destino para WhatsApp');
            abrirWhatsApp(sucursal.numero, mensaje, { pestana: pestanaWhatsApp });
        } catch {
            cerrarPestanaPrevia(pestanaWhatsApp);
        }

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
        `${inputBase} ${errors[field] ? 'border-[#ba1a1a] bg-red-50/40' : 'border-black/25'}`;

    const envioBloqueado = items.length === 0 || isSubmitting || hayItemsSinStock;

    return (
        <div className="min-h-screen overflow-x-clip bg-[#f5f5f5] text-[#1c1b1b] antialiased">
            <Head title="Finalizar pedido" />
            <LandingHeader canLogin={canLogin} />

            <main className="mx-auto w-full max-w-[1200px] px-4 pb-10 pt-5 sm:px-6 lg:pb-16 lg:pt-7">
                <nav aria-label="Progreso de compra" className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs sm:text-sm">
                    <Link href={route('carrito.index')} className="flex min-h-8 items-center gap-1 text-[#6000ca] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6000ca]">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" /> 1. Carrito
                    </Link>
                    <span aria-hidden="true" className="text-black/25">/</span>
                    <span aria-current="step" className="font-semibold text-[#6000ca]">2. Datos</span>
                    <span aria-hidden="true" className="text-black/25">/</span>
                    <span className="text-[#737373]">3. Confirmación</span>
                </nav>

                <header className="mb-6 lg:mb-8">
                    <p className="mb-1 text-xs text-[#737373]">Último paso</p>
                    <h1 className="text-2xl font-semibold leading-tight tracking-tight lg:text-[28px]">Finalizá tu pedido</h1>
                    <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#737373]">
                        Solo necesitamos unos datos para armar tu pedido. Lo coordinamos por WhatsApp.
                    </p>
                </header>

                <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-8">
                    {/* Un solo resumen: desplegable en celular y fijo al desplazarse en escritorio. */}
                    <aside className="min-w-0 lg:order-2 lg:sticky lg:top-36" aria-label="Resumen del pedido">
                        <button
                            type="button"
                            onClick={() => setResumenAbierto((abierto) => !abierto)}
                            aria-expanded={resumenAbierto}
                            aria-controls="resumen-del-pedido"
                            className="flex min-h-14 w-full items-center justify-between gap-3 rounded-lg border border-black/10 bg-white px-4 py-3 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6000ca] lg:hidden"
                        >
                            <span className="flex items-center gap-1.5 text-[#6000ca]">
                                {resumenAbierto ? 'Ocultar resumen' : 'Ver resumen'}
                                <ChevronDown className={`h-4 w-4 shrink-0 transition-transform motion-reduce:transition-none ${resumenAbierto ? 'rotate-180' : ''}`} aria-hidden="true" />
                            </span>
                            <span className="shrink-0 font-semibold tabular-nums">{formatPrice(totalConDescuento)}</span>
                        </button>
                        <div id="resumen-del-pedido" className={`${resumenAbierto ? 'mt-3 block' : 'hidden'} lg:mt-0 lg:block`}>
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
                    </aside>

                    <form id="form-checkout" onSubmit={handleSubmit} noValidate aria-label="Datos para finalizar el pedido" className="min-w-0 space-y-5 lg:order-1">
                        <section aria-labelledby="tipo-entrega-titulo" className="rounded-xl border border-black/10 bg-white">
                            <h2 id="tipo-entrega-titulo" className="border-b border-black/[0.08] px-5 py-5 text-lg font-semibold sm:px-6">¿Cómo lo recibís?</h2>
                            <div className="space-y-5 p-5 sm:p-6">
                                <div role="radiogroup" aria-labelledby="tipo-entrega-titulo" className="grid gap-3 sm:grid-cols-2">
                                    {[
                                        { id: TIPO_ENVIO, titulo: 'Envío', detalle: 'A sucursal de correo', icon: Truck },
                                        { id: TIPO_RETIRO, titulo: 'Retiro en oficina', detalle: oficinas.map((o) => o.nombre).join(' o '), icon: Store },
                                    ].map((opcion) => (
                                        <DeliveryOption key={opcion.id} name="tipo_entrega" value={opcion.id} checked={tipo === opcion.id} onChange={() => elegirTipo(opcion.id)} icon={opcion.icon} title={opcion.titulo} detail={opcion.detalle} />
                                    ))}
                                </div>

                                {!esRetiro ? (
                                    <div>
                                        <FormField label="Provincia" htmlFor="provincia" required error={errors.provincia}>
                                            <select
                                                id="provincia"
                                                name="provincia"
                                                autoComplete="address-level1"
                                                required
                                                value={form.provincia}
                                                onChange={update('provincia')}
                                                aria-invalid={Boolean(errors.provincia)}
                                                aria-describedby={errors.provincia ? 'provincia-error' : 'provincia-ayuda'}
                                                className={`${ic('provincia')} cursor-pointer pr-10`}
                                            >
                                                <option value="" disabled>Seleccioná tu provincia</option>
                                                {PROVINCIAS.map((p) => <option key={p} value={p}>{p}</option>)}
                                            </select>
                                        </FormField>
                                        <p id="provincia-ayuda" className="mt-2 text-xs leading-relaxed text-[#737373]" aria-live="polite">
                                            {form.provincia ? <>Te atiende <span className="font-medium text-[#6000ca]">{getSucursal(sucursalId).nombre}</span></> : 'Elegí tu provincia y te decimos qué sucursal te atiende.'}
                                        </p>
                                        <p className="mt-4 border-t border-black/[0.06] pt-4 text-xs leading-relaxed text-[#737373]">Después te pedimos DNI y datos de entrega por el chat.</p>
                                    </div>
                                ) : (
                                    <div data-field-error={errors.oficina ? 'true' : undefined} className="scroll-mt-40">
                                        <p id="oficina-titulo" className="mb-2 text-sm font-medium">Oficina donde retirás<span className="ml-1 text-[#737373]" aria-hidden="true">*</span></p>
                                        <div role="radiogroup" aria-labelledby="oficina-titulo" aria-required="true" className="grid gap-3 sm:grid-cols-2">
                                            {oficinas.map((sucursal) => (
                                                <DeliveryOption
                                                    key={sucursal.id}
                                                    name="oficina"
                                                    value={sucursal.id}
                                                    checked={sucursal.id === oficinaId}
                                                    onChange={() => {
                                                        setOficinaId(sucursal.id);
                                                        if (errors.oficina) setErrors((prev) => ({ ...prev, oficina: undefined }));
                                                    }}
                                                    title={sucursal.nombre}
                                                    invalid={errors.oficina}
                                                    describedBy={errors.oficina ? 'oficina-error' : 'oficina-ayuda'}
                                                />
                                            ))}
                                        </div>
                                        {errors.oficina ? (
                                            <p id="oficina-error" className="mt-2 text-sm text-[#ba1a1a]">{errors.oficina}</p>
                                        ) : (
                                            <p id="oficina-ayuda" className="mt-2 text-xs leading-relaxed text-[#737373]">Te escribimos por WhatsApp cuando esté listo para retirar.</p>
                                        )}
                                    </div>
                                )}
                            </div>
                        </section>

                        <section aria-labelledby="datos-titulo" className="rounded-xl border border-black/10 bg-white">
                            <h2 id="datos-titulo" className="border-b border-black/[0.08] px-5 py-5 text-lg font-semibold sm:px-6">Tus datos</h2>
                            <div className="space-y-5 p-5 sm:p-6">
                                <div className="grid gap-5 sm:grid-cols-2">
                                    <FormField label="Nombre y apellido" htmlFor="nombre" required error={errors.nombre} help="Como figura en tu DNI">
                                        <input
                                            id="nombre"
                                            name="name"
                                            type="text"
                                            autoComplete="name"
                                            autoCapitalize="words"
                                            enterKeyHint="next"
                                            required
                                            placeholder="Ana Pérez"
                                            value={form.nombre}
                                            onChange={update('nombre')}
                                            aria-invalid={Boolean(errors.nombre)}
                                            aria-describedby={errors.nombre ? 'nombre-error' : 'nombre-help'}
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
                                            enterKeyHint="done"
                                            required
                                            placeholder="11 2345-6789"
                                            value={form.telefono}
                                            onChange={update('telefono')}
                                            aria-invalid={Boolean(errors.telefono)}
                                            aria-describedby={errors.telefono ? 'telefono-error' : 'telefono-help'}
                                            className={ic('telefono')}
                                        />
                                    </FormField>
                                </div>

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
                                                className={`${inputBase} h-auto min-h-[6rem] resize-y border-black/25 py-3`}
                                            />
                                        </FormField>
                                    ) : (
                                        <button type="button" onClick={() => setNotaAbierta(true)} className="inline-flex min-h-11 items-center text-sm text-[#6000ca] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6000ca]">+ Agregar una nota</button>
                                    )}
                                </div>
                                {guardado && (
                                    <p className="border-t border-black/[0.06] pt-4 text-xs leading-relaxed text-[#737373]">
                                        Recordamos tus datos en este dispositivo.{' '}
                                        <button type="button" onClick={olvidarMisDatos} className="inline-flex min-h-8 items-center font-medium text-[#6000ca] underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6000ca]">No soy yo · borrar mis datos</button>
                                    </p>
                                )}
                            </div>
                        </section>

                        {centralNoDisponible && (
                            <div role="alert" data-checkout-alerta className="scroll-mt-40 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-900">
                                <p>{centralNoDisponible.mensaje}</p>
                                <button type="button" onClick={() => abrirWhatsApp((destino ?? getSucursal(sucursalId)).numero, centralNoDisponible.whatsapp)} className="mt-3 inline-flex min-h-11 items-center rounded-md bg-[#6000ca] px-4 font-semibold text-white hover:bg-[#4f00a8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6000ca] focus-visible:ring-offset-2">Escribinos por WhatsApp</button>
                            </div>
                        )}
                        {apiError && (
                            <div role="alert" data-checkout-alerta className="scroll-mt-40 rounded-lg border border-red-200 bg-red-50 p-4 text-sm leading-relaxed text-[#ba1a1a]">
                                {Array.isArray(apiError) ? <ul className="list-disc space-y-1 pl-4">{apiError.map((mensaje, i) => <li key={i}>{mensaje}</li>)}</ul> : apiError}
                            </div>
                        )}
                        {hayItemsSinStock && (
                            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm leading-relaxed text-[#ba1a1a]">
                                Tenés productos sin stock en el carrito. <Link href={route('carrito.index')} className="underline">Volvé al carrito</Link> para quitarlos y poder continuar.
                            </p>
                        )}
                        <div className="hidden lg:block">
                            <CheckoutSubmitButton disabled={envioBloqueado} isSubmitting={isSubmitting} />
                            <CheckoutSubmitNota />
                        </div>
                        <Link href={route('carrito.index')} className="flex min-h-11 items-center justify-center gap-1 text-sm text-[#6000ca] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6000ca] lg:hidden">
                            <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Volver al carrito
                        </Link>
                    </form>
                </div>
            </main>

            <LandingFooter />
            <div className="h-[calc(12rem+env(safe-area-inset-bottom))] bg-[#1c1b1b] lg:hidden" aria-hidden="true" />
            <div className="fixed inset-x-0 bottom-0 z-40 border-t border-black/10 bg-white px-4 pt-3 lg:hidden" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
                <div className="mx-auto max-w-xl">
                    {hayItemsSinStock && <p className="mb-2 text-xs leading-snug text-[#ba1a1a]">Tenés productos sin stock: volvé al carrito y sacalos para continuar.</p>}
                    <div className="mb-3 flex items-baseline justify-between gap-3">
                        <span className="text-sm">Total</span>
                        <span className="text-xl font-semibold tracking-tight tabular-nums">{formatPrice(totalConDescuento)}</span>
                    </div>
                    <CheckoutSubmitButton disabled={envioBloqueado} isSubmitting={isSubmitting} mobile />
                    <CheckoutSubmitNota mobile />
                </div>
            </div>
        </div>
    );
}
