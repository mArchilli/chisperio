import { useEffect, useState } from 'react';
import { Head, Link } from '@inertiajs/react';
import LandingHeader from '@/Components/Landing/LandingHeader';
import LandingFooter from '@/Components/Landing/LandingFooter';
import { useWhatsAppSucursal } from '@/Context/WhatsAppSucursalContext';
import { buildOrderMessage, abrirWhatsApp, getSucursal, mensajeRecordado } from '@/lib/whatsapp';
import { copiarAlPortapapeles } from '@/lib/portapapeles';
import { track, productContentId, comboContentId, CURRENCY } from '@/lib/pixel';

// Lo que pasa DESPUÉS de enviar el mensaje (enviarlo es el paso 2 de la pantalla, no va en esta lista).
const DESPUES = [
    {
        title: 'Coordinamos pago y envío',
        body: 'Acordamos el medio de pago y te pedimos tu DNI y los datos de entrega.',
    },
    {
        title: 'Tu pedido en camino',
        body: 'Una vez confirmado el pago, preparamos y despachamos tu compra.',
    },
];

// Retiro en oficina: no hay datos de entrega ni despacho.
const DESPUES_RETIRO = [
    {
        title: 'Coordinamos el pago',
        body: 'Acordamos el medio de pago y el horario para que pases a retirar.',
    },
    {
        title: 'Pasás a retirarlo',
        body: 'Te avisamos por WhatsApp cuando tu pedido esté listo en la oficina.',
    },
];

export default function ConfirmacionPedido({ canLogin }) {
    const { abrirSelectorWhatsApp } = useWhatsAppSucursal();
    const [message, setMessage] = useState(null);
    // Sucursal elegida en el checkout (Checkout.jsx la guarda junto al pedido).
    // Si no está —pedido viejo, sessionStorage limpiado— el botón cae al modal
    // de selección de sucursal en vez de abrir un número fijo.
    const [sucursal, setSucursal] = useState(null);
    const [esRetiro, setEsRetiro] = useState(false);
    const [numeroPedido, setNumeroPedido] = useState(null);
    // Se tocó el botón de WhatsApp: pasa a «Volver a abrir». No sabemos si el mensaje llegó a enviarse, así que no lo afirmamos.
    const [abierto, setAbierto] = useState(false);
    // Resultado del botón «Copiá el mensaje»: null | 'ok' | 'error'.
    const [copiado, setCopiado] = useState(null);

    useEffect(() => {
        try {
            const stored = sessionStorage.getItem('chisperio_last_order');
            const pedido = stored ? JSON.parse(stored) : null;

            // El mensaje completo (con nombre y teléfono) solo está en memoria, no en sessionStorage: sobrevive a la navegación
            // pero no a recargar la página. Tras recargar se arma uno sin datos personales con lo que sí se guardó (arranca con
            // el N° de pedido, que alcanza para que el negocio lo identifique).
            const mensaje = mensajeRecordado() ?? (pedido ? buildOrderMessage(pedido) : null);
            if (!mensaje) return;

            setMessage(mensaje);
            setEsRetiro(pedido?.entrega?.tipo === 'retiro');
            const sucursalId = sessionStorage.getItem('chisperio_last_sucursal');
            if (sucursalId) setSucursal(getSucursal(sucursalId));

            let ref = null;
            try {
                ref = JSON.parse(sessionStorage.getItem('chisperio_last_order_ref'));
            } catch {
                // Sin la referencia solo se pierde el N° en el título.
            }
            setNumeroPedido(ref?.id ?? pedido?.numero ?? null);
        } catch {
            // Formato viejo (texto plano guardado por una versión anterior de Checkout.jsx)
            // o JSON corrupto: no hay pedido estructurado para reconstruir el mensaje, se
            // omite el botón de reenvío en vez de mostrar algo roto.
        }
    }, []);

    // Meta Pixel: Purchase una sola vez por pedido. Solo corre al montar la página (el
    // botón de reenvío no lo dispara). La marca en localStorage se chequea ANTES de
    // disparar y se escribe inmediatamente DESPUÉS, así una recarga no lo repite.
    // `value` = `total` del pedido en el servidor (subtotal menos descuento): coincide con el
    // InitiateCheckout de Checkout.jsx.
    useEffect(() => {
        try {
            const ref = JSON.parse(sessionStorage.getItem('chisperio_last_order_ref'));
            const pedido = JSON.parse(sessionStorage.getItem('chisperio_last_order'));
            const total = Number(ref?.total);
            if (!ref?.id || ref.total == null || ref.total === '' || !Number.isFinite(total) || !pedido) return;

            const marca = `chisperio_pixel_purchase_${ref.id}`;
            if (localStorage.getItem(marca)) return;

            const items = pedido.items ?? [];
            const contentIds = items
                .map((item) => (item.combo_id ? comboContentId(item.combo_id) : item.producto_id ? productContentId(item.producto_id) : null))
                .filter(Boolean);

            track(
                'Purchase',
                {
                    content_ids: [...new Set(contentIds)],
                    content_type: 'product',
                    value: total,
                    currency: CURRENCY,
                    num_items: items.reduce((acc, item) => acc + (Number(item.cantidad) || 0), 0),
                },
                { eventID: `order_${ref.id}` }
            );
            localStorage.setItem(marca, '1');
        } catch {
            // Sin storage utilizable (o JSON corrupto) no se puede garantizar el "una sola
            // vez": se omite el evento antes que arriesgar duplicados.
        }
    }, []);

    // Siempre nace de un clic real: ahí ningún navegador bloquea la apertura.
    const enviarPorWhatsApp = () => {
        setAbierto(true);
        try {
            if (sucursal) {
                abrirWhatsApp(sucursal.numero, message);
            } else {
                abrirSelectorWhatsApp(message);
            }
        } catch {
            // Si no se pudo abrir, queda a la vista «Copiá el mensaje».
        }
    };

    const copiarMensaje = async () => {
        setCopiado((await copiarAlPortapapeles(message)) ? 'ok' : 'error');
    };

    const despues = esRetiro ? DESPUES_RETIRO : DESPUES;

    return (
        <div className="min-h-screen flex flex-col bg-[#fcf9f8] text-[#1c1b1b] antialiased">
            <Head title="Pedido registrado" />

            <LandingHeader canLogin={canLogin} />

            <main className="flex-1 flex items-start md:items-center justify-center px-5 py-8 md:px-6 md:py-20">
                <div className="w-full max-w-[1440px] flex justify-center">
                <div className="w-full max-w-[460px]">

                    {/* Acento de marca */}
                    <div className="w-10 h-[3px] rounded-full bg-gradient-to-r from-[#6000ca] to-[#FF00D4] mb-6 md:mb-8" />

                    {/* Encabezado */}
                    <h1 className="text-[32px] md:text-[44px] font-black text-[#1c1b1b] leading-[1.08] tracking-tight">
                        ¡Tu pedido quedó registrado!
                    </h1>
                    {numeroPedido && (
                        <p className="mt-2 text-lg font-bold text-[#6000ca]">Pedido #{numeroPedido}</p>
                    )}

                    {/* Paso 1: ya hecho */}
                    <p className="mt-6 text-base font-bold text-[#0f753e]">
                        <span className="sr-only">Paso 1 completo: </span>✓ Pedido registrado
                    </p>

                    {/* Paso 2: el protagonista de la pantalla */}
                    {message && (
                        <section
                            aria-labelledby="paso-whatsapp"
                            className="mt-4 rounded-2xl border-2 border-[#128c4a] bg-[#128c4a]/[0.06] p-5 md:p-6"
                        >
                            <h2 id="paso-whatsapp" className="text-xl md:text-2xl font-black leading-tight text-[#1c1b1b]">
                                <span className="sr-only">Paso 2: </span>② Enviá el mensaje por WhatsApp
                            </h2>
                            <p className="mt-2 text-base leading-relaxed text-[#1c1b1b]">
                                Es el último paso: así coordinamos con vos y preparamos tu pedido.
                            </p>

                            <button
                                type="button"
                                onClick={enviarPorWhatsApp}
                                className="mt-5 w-full flex min-h-[3.5rem] items-center justify-center gap-2.5 rounded-xl bg-[#128c4a] px-4 py-3.5 text-base font-bold text-white shadow-md shadow-green-900/15 transition-all hover:bg-[#0f753e] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#128c4a] focus-visible:ring-offset-2"
                            >
                                <svg className="h-6 w-6 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
                                </svg>
                                {abierto ? 'Volver a abrir WhatsApp' : 'Enviar pedido por WhatsApp'}
                            </button>

                            <p className="mt-3 text-center text-sm leading-snug text-[#1c1b1b]">
                                Se abre WhatsApp con el mensaje ya escrito. Tocá Enviar.
                                {sucursal && <span className="block text-[#3d3747]">Va a la sucursal {sucursal.nombre}.</span>}
                            </p>

                            <p className="mt-4 border-t border-[#128c4a]/20 pt-3 text-center text-sm text-[#1c1b1b]">
                                ¿No se abrió?{' '}
                                <button
                                    type="button"
                                    onClick={copiarMensaje}
                                    className="inline-flex min-h-11 items-center font-bold text-[#6000ca] underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6000ca]"
                                >
                                    Copiá el mensaje
                                </button>
                            </p>

                            <div role="status" aria-live="polite">
                                {copiado === 'ok' && (
                                    <p className="text-center text-sm font-semibold leading-snug text-[#0f753e]">
                                        Mensaje copiado. Pegalo en el chat de WhatsApp
                                        {sucursal ? ` de ${sucursal.nombre}${sucursal.telefonoLegible ? ` (${sucursal.telefonoLegible})` : ''}` : ''}.
                                    </p>
                                )}
                                {copiado === 'error' && (
                                    <p className="text-center text-sm font-semibold leading-snug text-[#ba1a1a]">
                                        No pudimos copiarlo solo. Seleccioná el texto de abajo, copialo y pegalo en el chat de WhatsApp.
                                    </p>
                                )}
                            </div>
                            {copiado === 'error' && (
                                <textarea
                                    readOnly
                                    rows={6}
                                    value={message}
                                    onFocus={(e) => e.target.select()}
                                    aria-label="Mensaje del pedido"
                                    className="mt-2 w-full rounded-lg border border-black/20 bg-white p-3 text-base text-[#1c1b1b]"
                                />
                            )}
                        </section>
                    )}

                    {/* Lo que sigue después de enviar el mensaje */}
                    <div className="mt-8 border-t border-[#e5e2e1] pt-6">
                        <h2 className="mb-4 text-sm font-black uppercase tracking-widest text-[#4a4455]">Y después</h2>
                        <ul className="space-y-4">
                            {despues.map(({ title, body }) => (
                                <li key={title}>
                                    <p className="font-bold text-[#1c1b1b] text-sm leading-snug mb-1">{title}</p>
                                    <p className="text-[#4a4455] text-sm leading-relaxed">{body}</p>
                                </li>
                            ))}
                        </ul>
                    </div>

                    <Link
                        href={route('tienda.index')}
                        className="mt-6 flex items-center justify-center gap-1.5 text-sm font-semibold text-[#4a4455] hover:text-[#6000ca] transition-colors py-2"
                    >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                        </svg>
                        Seguir explorando el catálogo
                    </Link>

                </div>
                </div>
            </main>

            <LandingFooter />
        </div>
    );
}
