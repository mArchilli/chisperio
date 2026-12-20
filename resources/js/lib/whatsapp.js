// Con extensión para que `node --test` (tests/js) pueda importar este módulo; Vite lo resuelve igual.
import { track } from './pixel.js';

/**
 * Arma el texto del mensaje de WhatsApp para un pedido. Única fuente de verdad del
 * formato: antes se armaba a mano en Checkout.jsx y se replicaba tal cual (como
 * texto ya renderizado) desde ConfirmacionPedido.jsx — si mañana cambia el formato,
 * alcanza con tocar este archivo.
 *
 * Shape esperado de `pedido`:
 * {
 *   numero: number | null,   // N° de pedido que devolvió el servidor; sin él (central caído) el mensaje no lo menciona
 *   entrega: { tipo: 'envio' | 'retiro', oficina: string | null },  // oficina = nombre de la sucursal donde retira
 *   cliente: { nombre, telefono, provincia },  // cualquier dato vacío o ausente se omite del mensaje
 *   observaciones: string | null,
 *   items: [{
 *     titulo, cantidad, subtotalItem,
 *     variante: { nombre } | null,
 *     colorPersonalizadoTexto: string | null,
 *     addons: [{ nombre, texto_personalizado }],
 *   } | {
 *     // Línea de combo (ver itemsIncluidosCombo en lib/combo.js): en vez de
 *     // variante/addons, cada componente con su color (fijo o elegido), y si el
 *     // combo en sí tiene envío gratis (Combo.envio_gratis, independiente del monto
 *     // mínimo global de envío gratis).
 *     titulo, cantidad, subtotalItem,
 *     componentes: [{ titulo, cantidad, varianteNombre: string | null }],
 *     envioGratis: boolean,
 *   }],
 *   subtotal: number,
 *   codigoDescuento: string | null,
 *   montoDescuento: number,
 *   total: number,   // subtotal menos descuento; la forma de pago no se elige en la web: se coordina por WhatsApp
 *   // alcanzado = superó el monto mínimo del admin; porCombo = lleva únicamente un combo con
 *   // envío gratis propio (ver lib/envioGratis.js). Son motivos independientes.
 *   envioGratis: { alcanzado: boolean, porCombo?: boolean, montoMinimo: number } | null,
 * }
 */

/**
 * Sucursales de atención. Los datos —nombre, número de WhatsApp, si está activa— y qué provincia atiende cada una las configura el
 * ADMIN en «Sucursales» y llegan del servidor en la prop compartida `sucursalesConfig` (ver SucursalesService::paraElFrontend). Acá
 * no hay ningún número ni reparto fijo: `app.jsx` llama a `configurarSucursales` con esa prop antes de dibujar cada página, y el
 * resto de las funciones leen de ahí. Única fuente de verdad del número.
 *
 * `numero`: formato internacional sin `+`, como esperan wa.me y whatsapp://.
 */
let configuracion = { sucursales: [], provincias: [], porDefecto: 'buenos-aires' };
let sucursalesConInstagram = [];

// Las cuentas de Instagram son de cada sede pero no se configuran desde el admin: quedan acá, por id de sucursal.
const INSTAGRAM_POR_SUCURSAL = {
    'buenos-aires': { instagram: 'https://www.instagram.com/chisperio.argentina/', instagramHandle: '@chisperio.argentina' },
    cordoba: { instagram: 'https://www.instagram.com/chisperio.cordoba/', instagramHandle: '@chisperio.cordoba' },
};

/** Guarda la configuración que mandó el servidor (la misma referencia no se vuelve a procesar). */
export function configurarSucursales(nueva) {
    if (!nueva || nueva === configuracion) return;
    configuracion = nueva;
    sucursalesConInstagram = (nueva.sucursales ?? []).map((sucursal) => ({ ...sucursal, ...INSTAGRAM_POR_SUCURSAL[sucursal.id] }));
}

/** Todas las sucursales, activas o no (para rótulos de pedidos y usuarios que pertenecen a una sucursal desactivada). */
export const getSucursales = () => sucursalesConInstagram;

/** Solo las activas: las que se ofrecen para retirar, contactar o asignar a un vendedor nuevo. */
export const getSucursalesActivas = () => sucursalesConInstagram.filter((sucursal) => sucursal.activa);

/** Nombre de una sucursal por id (`undefined` si no existe): reemplaza al viejo mapa SUCURSAL_LABELS. */
export const sucursalLabel = (id) => sucursalesConInstagram.find((sucursal) => sucursal.id === id)?.nombre;

/** La sucursal que atiende lo que no se reconoce (la configurada si está activa; si no, la primera activa). */
export const sucursalPorDefectoId = () => configuracion.porDefecto;

/** Las provincias del checkout, en su orden. */
export const provinciasDelCheckout = () => (configuracion.provincias ?? []).map((provincia) => provincia.nombre);

const normalizarProvincia = (texto) =>
    String(texto ?? '')
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();

/**
 * Id de la sucursal que atiende `provincia` según la asignación configurada. Sin provincia o sin coincidencia →
 * la sucursal por defecto. Es la MISMA regla que `Sucursal::paraProvincia` en el servidor, que es quien decide de verdad.
 */
export function sucursalSugeridaId(provincia) {
    const buscada = normalizarProvincia(provincia);
    if (!buscada) return sucursalPorDefectoId();
    const match = (configuracion.provincias ?? []).find((p) => normalizarProvincia(p.nombre) === buscada);
    return match ? match.sucursal : sucursalPorDefectoId();
}

/** Sucursal por id; si el id no existe, la primera activa (o la primera). */
export function getSucursal(id) {
    return (
        sucursalesConInstagram.find((sucursal) => sucursal.id === id) ??
        sucursalesConInstagram.find((sucursal) => sucursal.activa) ??
        sucursalesConInstagram[0]
    );
}
export const WHATSAPP_MENSAJE_POR_DEFECTO = '¡Hola! Necesito asesoramiento 😊';

const UA_MOVIL = /Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i;
// Navegadores internos de Instagram y Facebook: suelen bloquear el esquema whatsapp://, así que ahí se usa wa.me.
const UA_NAVEGADOR_INTERNO = /Instagram|FBAN|FBAV/i;

const userAgentActual = () => (typeof navigator !== 'undefined' ? (navigator.userAgent ?? '') : '');

export const esDispositivoMovil = (ua = userAgentActual()) => UA_MOVIL.test(ua);
export const esNavegadorInterno = (ua = userAgentActual()) => UA_NAVEGADOR_INTERNO.test(ua);

/** True cuando WhatsApp se abre en una pestaña nueva (escritorio); en celular y navegadores internos se navega en la misma. */
export const abreEnPestanaNueva = (ua = userAgentActual()) => !esDispositivoMovil(ua) && !esNavegadorInterno(ua);

/**
 * Reemplaza por U+FFFD los surrogates sueltos (p. ej. un emoji cortado por un `maxlength`): `encodeURIComponent` lanza
 * `URIError` con ellos. Un par bien formado se deja intacto.
 */
export function quitarSurrogatesSueltos(texto) {
    let resultado = '';
    for (let i = 0; i < texto.length; i++) {
        const codigo = texto.charCodeAt(i);
        if (codigo >= 0xd800 && codigo <= 0xdbff) {
            const siguiente = texto.charCodeAt(i + 1);
            if (siguiente >= 0xdc00 && siguiente <= 0xdfff) {
                resultado += texto[i] + texto[i + 1];
                i++;
            } else {
                resultado += '\uFFFD';
            }
        } else if (codigo >= 0xdc00 && codigo <= 0xdfff) {
            resultado += '\uFFFD';
        } else {
            resultado += texto[i];
        }
    }
    return resultado;
}

/** `encodeURIComponent` que nunca lanza: si el texto trae surrogates sueltos, los limpia y reintenta. */
export function codificarMensaje(mensaje) {
    const texto = String(mensaje ?? '');
    try {
        return encodeURIComponent(texto);
    } catch {
        return encodeURIComponent(quitarSurrogatesSueltos(texto));
    }
}

/**
 * URL a abrir según el dispositivo: celular → deep link nativo `whatsapp://send` (sin cambios); escritorio y navegadores
 * internos de Instagram/Facebook → `https://wa.me/…`.
 */
export function urlDeWhatsApp(numero, mensaje = WHATSAPP_MENSAJE_POR_DEFECTO, ua = userAgentActual()) {
    const texto = codificarMensaje(mensaje);
    if (esNavegadorInterno(ua) || !esDispositivoMovil(ua)) {
        return `https://wa.me/${numero}?text=${texto}`;
    }
    return `whatsapp://send?phone=${numero}&text=${texto}`;
}

/**
 * Escritorio: abre YA una pestaña en blanco, para llamarla de forma síncrona dentro del clic de "Confirmar pedido". Los
 * navegadores (Safari sobre todo) bloquean un `window.open` que se dispara después de un `await`; con la pestaña ya abierta, al
 * confirmar el servidor solo hay que asignarle la URL (ver `abrirWhatsApp`, opción `pestana`). Mientras espera dice
 * «Procesando tu pedido…». Devuelve `null` en celular, en navegadores internos o si el navegador la bloqueó: en ese caso no
 * pasa nada grave, queda el botón de la pantalla de confirmación.
 *
 * No se usa `noopener` (devolvería siempre `null` y no tendríamos la referencia): el `opener` se anula a mano.
 */
export function abrirPestanaPrevia() {
    if (!abreEnPestanaNueva()) return null;
    try {
        const pestana = window.open('', '_blank');
        if (!pestana) return null;
        try {
            pestana.opener = null;
        } catch {
            // Sin permiso para tocarlo: igual se usa la pestaña.
        }
        try {
            pestana.document.title = 'Procesando tu pedido…';
            pestana.document.body.style.cssText =
                'margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font:600 18px system-ui,sans-serif;color:#1c1b1b;background:#fcf9f8';
            pestana.document.body.textContent = 'Procesando tu pedido…';
        } catch {
            // Queda en blanco hasta que se le asigne la URL.
        }
        return pestana;
    } catch {
        return null;
    }
}

/** Cierra la pestaña previa (el pedido falló). Segura con `null` o con una pestaña que el usuario ya cerró. */
export function cerrarPestanaPrevia(pestana) {
    try {
        pestana?.close();
    } catch {
        // Nada que hacer.
    }
}

/**
 * Abre WhatsApp hacia `numero` (formato internacional sin `+`) con `mensaje`
 * prellenado. En mobile usa el deep link nativo (`window.location.href`); en los navegadores internos de Instagram/Facebook
 * la misma navegación pero a wa.me; en desktop, wa.me en una pestaña nueva.
 *
 * `evento`: evento del Meta Pixel a disparar al abrir (ver lib/pixel.js). Solo lo
 * pasa el modal de contacto ('Contact'); el envío del pedido desde Checkout y el
 * reenvío desde ConfirmacionPedido NO lo pasan, para no contar contactos falsos.
 *
 * `pestana`: la que devolvió `abrirPestanaPrevia()`. Solo escritorio: se le asigna la URL en vez de abrir otra. Si el usuario ya
 * la cerró no se abre nada (el botón de la confirmación sigue disponible).
 */
export function abrirWhatsApp(numero, mensaje = WHATSAPP_MENSAJE_POR_DEFECTO, { evento, pestana = null } = {}) {
    // Antes de abrir: en mobile el deep link puede descargar la página.
    if (evento) track(evento);

    const ua = userAgentActual();
    const url = urlDeWhatsApp(numero, mensaje, ua);

    if (esDispositivoMovil(ua) || esNavegadorInterno(ua)) {
        window.location.href = url;
        return;
    }

    if (pestana) {
        if (pestana.closed) return;
        try {
            pestana.location.href = url;
            return;
        } catch {
            // No se pudo asignar: se intenta abrir una nueva.
        }
    }
    window.open(url, '_blank', 'noopener,noreferrer');
}

const formatPrice = (price) =>
    new Intl.NumberFormat('es-AR', {
        style: 'currency',
        currency: 'ARS',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
    }).format(price);

/** La forma de pago no se elige en la web: se arregla con la sucursal por WhatsApp. */
const FORMA_DE_PAGO_A_COORDINAR = '💳 Forma de pago: a coordinar por WhatsApp';

/**
 * Líneas de detalle de un item: cantidad + título + subtotal (ya con recargo de
 * variante y add-ons incluidos), más "Color: {nombre}", "Color solicitado: {texto}"
 * (solo cuando la variante es "Otro / a elección del cliente") y una línea por cada
 * personalización, solo cuando el item efectivamente los tiene — un item sin nada de
 * eso no agrega ninguna línea extra.
 */
function lineasItem(item) {
    const lineas = [`• ${item.titulo} x${item.cantidad} — ${formatPrice(item.subtotalItem)}`];

    // Línea de combo: en vez de un único color, lista cada producto incluido con su
    // variante (fija o elegida) — ver itemsIncluidosCombo (lib/combo.js), que arma
    // este array en Checkout.jsx antes de llamar a buildOrderMessage.
    if (item.componentes) {
        lineas.push('   Incluye:');
        item.componentes.forEach((componente) => {
            const color = componente.varianteNombre ? ` (Color: ${componente.varianteNombre})` : '';
            lineas.push(`     - ${componente.cantidad}x ${componente.titulo}${color}`);
        });
        if (item.envioGratis) {
            lineas.push('   🚚 Este combo incluye envío gratis');
        }
        return lineas;
    }

    if (item.variante) {
        lineas.push(`   Color: ${item.variante.nombre}`);
    }

    if (item.colorPersonalizadoTexto) {
        lineas.push(`   Color solicitado: ${item.colorPersonalizadoTexto}`);
    }

    (item.addons || []).forEach((addon) => {
        lineas.push(
            `   ${addon.nombre}${addon.texto_personalizado ? `: "${addon.texto_personalizado}"` : ''}`
        );
    });

    return lineas;
}

/** "🚚 Envío — Mendoza" / "🏬 Retiro en oficina — Córdoba". Nada si el pedido no trae el tipo de entrega. */
function lineaEntrega(pedido) {
    const { entrega, cliente } = pedido;
    if (!entrega) return null;
    if (entrega.tipo === 'retiro') {
        return `🏬 *Retiro en oficina*${entrega.oficina ? ` — ${entrega.oficina}` : ''}`;
    }
    return `🚚 *Envío*${cliente?.provincia ? ` — ${cliente.provincia}` : ''}`;
}

/** Los datos de contacto que haya (nombre, teléfono): una línea por cada uno, sin líneas vacías. */
function lineasCliente(cliente) {
    if (!cliente) return [];
    return [
        cliente.nombre ? `Nombre: ${cliente.nombre}` : null,
        cliente.telefono ? `Teléfono: ${cliente.telefono}` : null,
    ].filter(Boolean);
}

/**
 * El mensaje completo del pedido recién creado, solo en memoria: lleva el nombre y el teléfono, que no se guardan en
 * sessionStorage. Sobrevive a la navegación entre páginas (Inertia no recarga el JS) pero no a un F5: ahí la pantalla de
 * confirmación arma uno sin datos personales con lo que sí se guardó.
 */
let mensajeEnMemoria = null;
export const recordarMensaje = (mensaje) => {
    mensajeEnMemoria = mensaje;
};
export const mensajeRecordado = () => mensajeEnMemoria;

/**
 * Umbrales del acortado del mensaje, medidos sobre el texto SIN codificar (`String.length`: un emoji cuenta 2). No hay un
 * límite oficial de WhatsApp para el texto precargado: se ajustan acá, después de probar con un pedido grande en un teléfono.
 *   - hasta LIMITE_MENSAJE_COMPLETO → mensaje completo (variantes, personalizaciones, componentes de combos);
 *   - más → una línea corta por ítem, apuntando a LIMITE_MENSAJE_COMPACTO;
 *   - si aun así se pasa → resumen (N° de pedido, nombre, teléfono y total).
 */
export const LIMITE_MENSAJE_COMPLETO = 1500;
export const LIMITE_MENSAJE_COMPACTO = 2000;
// Recortes del mensaje compacto, para que un nombre o una observación larga no lo hagan pasar el límite solos.
export const NOMBRE_MAX_EN_COMPACTO = 60;
export const OBSERVACIONES_MAX_EN_COMPACTO = 200;

/** Recorta a `max` caracteres (sin partir un emoji) y agrega «…» si cortó. */
function recortar(texto, max) {
    const caracteres = Array.from(String(texto ?? '').trim());
    if (caracteres.length <= max) return caracteres.join('');
    return `${caracteres.slice(0, max - 1).join('').trimEnd()}…`;
}

/** Primera línea: arranca con «Pedido #N». Sin N° (el central no respondió y el pedido no se creó) queda el título de siempre. */
const encabezadoDelMensaje = (pedido) =>
    pedido.numero ? `*Pedido #${pedido.numero}* — Nuevo pedido web Chisperío` : '*Nuevo Pedido Web - Chisperío*';

/** Una línea por ítem, sin variantes ni extras: «• 2 × Nombre». */
const lineaItemCompacta = (item) => `• ${item.cantidad} × ${recortar(item.titulo, NOMBRE_MAX_EN_COMPACTO)}`;

/**
 * Mensaje en tres capas según su largo (ver los umbrales de arriba). Los umbrales se pueden pasar para probar:
 * `buildOrderMessage(pedido, { completo, compacto })`.
 */
export function buildOrderMessage(pedido, { completo = LIMITE_MENSAJE_COMPLETO, compacto = LIMITE_MENSAJE_COMPACTO } = {}) {
    const detallado = mensajeDetallado(pedido);
    if (detallado.length <= completo) return detallado;

    const corto = mensajeCompacto(pedido);
    // Sin N° de pedido el pedido no existe en el sistema (no hay «detalle» al que remitir): el resumen dejaría al negocio sin
    // los productos, así que se queda el compacto aunque pase el límite.
    if (corto.length <= compacto || !pedido.numero) return corto;

    return mensajeResumen(pedido);
}

function mensajeCompacto(pedido) {
    const { cliente, envioGratis } = pedido;
    const contacto = lineasCliente(cliente);
    const observaciones = recortar(pedido.observaciones, OBSERVACIONES_MAX_EN_COMPACTO);

    return [
        encabezadoDelMensaje(pedido),
        lineaEntrega(pedido),
        '',
        ...contacto,
        contacto.length > 0 ? '' : null,
        '📦 *Productos:*',
        ...pedido.items.map(lineaItemCompacta),
        envioGratis?.alcanzado || envioGratis?.porCombo ? '🚚 Envío gratis' : null,
        '',
        pedido.codigoDescuento ? `Descuento (${pedido.codigoDescuento}): -${formatPrice(pedido.montoDescuento)}` : null,
        `*Total: ${formatPrice(pedido.total)} ARS*`,
        FORMA_DE_PAGO_A_COORDINAR,
        observaciones ? `📝 *Observaciones:* ${observaciones}` : null,
        pedido.numero ? `Detalle completo en el pedido #${pedido.numero}.` : null,
    ]
        .filter((linea) => linea !== null)
        .join('\n');
}

function mensajeResumen(pedido) {
    return [
        encabezadoDelMensaje(pedido),
        ...lineasCliente(pedido.cliente),
        `*Total: ${formatPrice(pedido.total)} ARS*`,
        `Ver detalle en el pedido #${pedido.numero}.`,
    ].join('\n');
}

function mensajeDetallado(pedido) {
    const { cliente, envioGratis } = pedido;
    const contacto = lineasCliente(cliente);

    return [
        encabezadoDelMensaje(pedido),
        lineaEntrega(pedido),
        '',
        ...contacto,
        contacto.length > 0 ? '' : null,
        '📦 *Productos:*',
        ...pedido.items.flatMap(lineasItem),
        envioGratis?.alcanzado || envioGratis?.porCombo ? '' : null,
        envioGratis?.alcanzado
            ? `🚚 Envío gratis por superar el monto de ${formatPrice(envioGratis.montoMinimo)}`
            : envioGratis?.porCombo
              ? '🚚 Envío gratis por comprar el combo'
              : null,
        '',
        `Subtotal: ${formatPrice(pedido.subtotal)}`,
        pedido.codigoDescuento ? `Descuento (${pedido.codigoDescuento}): -${formatPrice(pedido.montoDescuento)}` : null,
        `*Total: ${formatPrice(pedido.total)} ARS*`,
        FORMA_DE_PAGO_A_COORDINAR,
        pedido.observaciones ? '' : null,
        pedido.observaciones ? `📝 *Observaciones:* ${pedido.observaciones}` : null,
    ]
        .filter((linea) => linea !== null)
        .join('\n');
}

/**
 * Normaliza un teléfono cargado a mano por el cliente (ej. "11 2345-6789",
 * "011 15 2345-6789", "+54 9 351 676-6208") al formato internacional sin `+` que
 * esperan wa.me/whatsapp:// para celulares argentinos (549 + área + número, sin
 * el 0 ni el 15). Si no se reconoce como un número argentino de 10 dígitos, se
 * devuelve el número tal cual (solo dígitos), asumiendo que ya trae su código de
 * país. `null` si no hay dígitos suficientes para armar un número.
 */
export function normalizarTelefonoWhatsApp(telefono) {
    let digitos = String(telefono ?? '').replace(/\D/g, '').replace(/^00/, '');

    if (digitos.length < 8) return null;

    if (digitos.startsWith('54')) {
        // 54 + 10 dígitos (fijo/sin 9) → falta el 9 de celular; 549 + 10 ya está bien.
        if (digitos.length === 12) digitos = `549${digitos.slice(2)}`;
        return digitos;
    }

    digitos = digitos.replace(/^0/, '');

    // "15" entre el código de área (2 a 4 dígitos) y el número: 12 dígitos → 10.
    if (digitos.length === 12) {
        for (const largoArea of [2, 3, 4]) {
            if (digitos.slice(largoArea, largoArea + 2) === '15') {
                digitos = digitos.slice(0, largoArea) + digitos.slice(largoArea + 2);
                break;
            }
        }
    }

    return digitos.length === 10 ? `549${digitos}` : digitos;
}

/**
 * Mensaje de WhatsApp con el resumen de un pedido ya guardado, para que admin/vendedor
 * se lo mande al cliente desde el detalle del pedido. `pedido` es el que llega del
 * servidor (snake_case, items con combo_items_seleccionados / addons_seleccionados).
 * Reusa lineasItem para que cada producto se vea igual que en el mensaje del checkout.
 */
export function buildPedidoClienteMessage(pedido) {
    const items = pedido.items.map((item) =>
        item.combo_id
            ? {
                  titulo: item.titulo,
                  cantidad: item.cantidad,
                  subtotalItem: Number(item.subtotal),
                  componentes: (item.combo_items_seleccionados || []).map((componente) => ({
                      titulo: componente.titulo,
                      cantidad: componente.cantidad_total,
                      varianteNombre: componente.variante_nombre,
                  })),
                  // El motivo va una sola vez abajo (por monto o por combo), no por línea.
                  envioGratis: false,
              }
            : {
                  titulo: item.titulo,
                  cantidad: item.cantidad,
                  subtotalItem: Number(item.subtotal),
                  variante: item.variante_nombre ? { nombre: item.variante_nombre } : null,
                  colorPersonalizadoTexto: item.color_personalizado_texto,
                  addons: item.addons_seleccionados || [],
              }
    );

    const conTarjeta = Boolean(pedido.plan_pago_tarjeta_id);
    const totalFinal = Number(conTarjeta ? pedido.total_con_recargo : pedido.total);

    return [
        `¡Hola ${pedido.cliente_nombre}! 👋 Te escribimos de *Chisperío* por tu pedido #${pedido.id}.`,
        '',
        '📦 *Resumen de tu pedido:*',
        ...items.flatMap(lineasItem),
        pedido.envio_gratis ? '' : null,
        pedido.envio_gratis
            ? Number(pedido.envio_gratis_monto_minimo) > 0 && Number(pedido.subtotal) >= Number(pedido.envio_gratis_monto_minimo)
                ? `🚚 Envío gratis por superar el monto de ${formatPrice(pedido.envio_gratis_monto_minimo)}`
                : '🚚 Envío gratis por comprar el combo'
            : null,
        '',
        `Subtotal: ${formatPrice(pedido.subtotal)}`,
        pedido.codigo_descuento_texto
            ? `Descuento (${pedido.codigo_descuento_texto}): -${formatPrice(pedido.descuento_monto)}`
            : null,
        conTarjeta
            ? `Recargo (${pedido.plan_pago_nombre}): +${formatPrice(pedido.recargo_monto)}`
            : null,
        `*Total: ${formatPrice(totalFinal)} ARS*`,
        conTarjeta
            ? `💳 Forma de pago: Tarjeta de crédito — ${
                  pedido.plan_pago_cuotas === 1
                      ? `1 cuota de ${formatPrice(totalFinal)}`
                      : `${pedido.plan_pago_cuotas} cuotas de ${formatPrice(totalFinal / pedido.plan_pago_cuotas)} c/u`
              }`
            : FORMA_DE_PAGO_A_COORDINAR,
        pedido.observaciones ? '' : null,
        pedido.observaciones ? `📝 *Observaciones:* ${pedido.observaciones}` : null,
        '',
        '¿Está todo correcto? 😊',
    ]
        .filter((linea) => linea !== null)
        .join('\n');
}

/** Los datos que el empaquetador necesita para despachar con transportista (espeja App\Rukoz\DatosDeEnvio::REQUERIDOS). */
export const DATOS_DE_ENVIO = [
    { campo: 'cliente_dni', nombre: 'DNI' },
    { campo: 'cliente_ciudad', nombre: 'Localidad' },
    { campo: 'cliente_codigo_postal', nombre: 'Código postal' },
    { campo: 'cliente_telefono', nombre: 'Teléfono' },
];

/** Los datos de envío que le faltan a un pedido (`[{ campo, nombre }]`). */
export const datosDeEnvioFaltantes = (pedido) =>
    DATOS_DE_ENVIO.filter(({ campo }) => String(pedido?.[campo] ?? '').trim() === '');

/**
 * Mensaje para pedirle al cliente, por WhatsApp, lo que falta para despachar. `faltantes` = `[{ nombre }]`.
 */
export function buildPedidoDatosFaltantesMessage(pedido, faltantes) {
    return [
        `¡Hola ${pedido.cliente_nombre}! 👋 Te escribimos de *Chisperío* por tu pedido #${pedido.id}.`,
        '',
        'Para poder despacharlo necesitamos que nos pases:',
        ...faltantes.map(({ nombre }) => `• ${nombre}`),
        '',
        '¡Gracias! 😊',
    ].join('\n');
}