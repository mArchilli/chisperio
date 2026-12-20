// Tests de resources/js/lib/whatsapp.js con el runner nativo de Node: `npm run test:js` (sin dependencias).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import {
    LIMITE_MENSAJE_COMPACTO,
    LIMITE_MENSAJE_COMPLETO,
    abreEnPestanaNueva,
    abrirPestanaPrevia,
    abrirWhatsApp,
    buildOrderMessage,
    cerrarPestanaPrevia,
    codificarMensaje,
    esDispositivoMovil,
    esNavegadorInterno,
    quitarSurrogatesSueltos,
    urlDeWhatsApp,
} from '../../resources/js/lib/whatsapp.js';

const UA = {
    chromeEscritorio: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    safariEscritorio: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
    androidChrome: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
    iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    instagramAndroid: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 Instagram 330.0.0.0.0 Android',
    instagramIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.0.0.0',
    facebookIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/450.0.0.0;FBBV/1;FBDV/iPhone14,2]',
    facebookAndroid: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/450.0.0.0;]',
};

const NUMERO = '5491122334455';

/* ─── Entorno de navegador simulado ──────────────────────────────────────────── */

const originales = {
    window: Object.getOwnPropertyDescriptor(globalThis, 'window'),
    navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator'),
};

function definir(nombre, valor) {
    Object.defineProperty(globalThis, nombre, { value: valor, configurable: true, writable: true });
}

function restaurar(nombre) {
    if (originales[nombre]) Object.defineProperty(globalThis, nombre, originales[nombre]);
    else delete globalThis[nombre];
}

/** Instala `window` y `navigator` falsos y devuelve lo que se llamó sobre ellos. */
function entorno(userAgent, { openDevuelve } = {}) {
    const llamadas = { open: [] };
    const ventana = {
        location: { href: '', pathname: '/checkout' },
        open: (...args) => {
            llamadas.open.push(args);
            return openDevuelve === undefined ? null : openDevuelve;
        },
    };
    definir('window', ventana);
    definir('navigator', { userAgent });
    return { ventana, llamadas };
}

/** Pestaña falsa, como la que devuelve `window.open('', '_blank')`. */
function pestanaFalsa() {
    const cuerpo = { style: {}, textContent: '' };
    return {
        opener: 'la-pagina-original',
        closed: false,
        location: { href: '' },
        document: { title: '', body: cuerpo },
        cerrada: 0,
        close() {
            this.closed = true;
            this.cerrada++;
        },
    };
}

beforeEach(() => {
    definir('window', { location: { href: '', pathname: '/' }, open: () => null });
    definir('navigator', { userAgent: UA.chromeEscritorio });
});

afterEach(() => {
    restaurar('window');
    restaurar('navigator');
});

/* ─── Pedidos de prueba ──────────────────────────────────────────────────────── */

const producto = (i, extra = {}) => ({
    producto_id: i,
    titulo: `Pistola de Confeti Metalizado Profesional Edición Especial Fiesta Nro ${i}`,
    cantidad: 3,
    subtotalItem: 123456,
    variante: { nombre: 'Rosa Fucsia Brillante' },
    colorPersonalizadoTexto: null,
    addons: [{ nombre: 'Personalización', texto_personalizado: 'Feliz cumple Valentina & Mateo #1 100%' }],
    ...extra,
});

const combo = (i) => ({
    combo_id: i,
    titulo: `Combo Fiesta Total Cotillón Premium Nro ${i}`,
    cantidad: 2,
    subtotalItem: 345678,
    envioGratis: true,
    componentes: Array.from({ length: 6 }, (_, k) => ({
        titulo: `Máquina de humo y chispa fría XL modelo ${k}`,
        cantidad: 2,
        varianteNombre: 'Azul Eléctrico',
    })),
});

const pedidoCon = (items, extra = {}) => ({
    numero: 4821,
    entrega: { tipo: 'envio', oficina: null },
    cliente: { nombre: 'María José Fernández', telefono: '11 2345-6789', provincia: 'Buenos Aires' },
    observaciones: 'Entregar por la tarde, timbre 2B.',
    items,
    subtotal: 1000000,
    codigoDescuento: 'VERANO10',
    montoDescuento: 100000,
    total: 900000,
    envioGratis: { alcanzado: true, porCombo: false, montoMinimo: 100000 },
    ...extra,
});

const productos = (n) => Array.from({ length: n }, (_, i) => producto(i + 1));

/* ─── Detección de dispositivo ───────────────────────────────────────────────── */

test('esDispositivoMovil y esNavegadorInterno distinguen cada entorno', () => {
    assert.equal(esDispositivoMovil(UA.chromeEscritorio), false);
    assert.equal(esDispositivoMovil(UA.safariEscritorio), false);
    assert.equal(esDispositivoMovil(UA.androidChrome), true);
    assert.equal(esDispositivoMovil(UA.iphoneSafari), true);

    for (const ua of [UA.instagramAndroid, UA.instagramIphone, UA.facebookIphone, UA.facebookAndroid]) {
        assert.equal(esNavegadorInterno(ua), true, ua);
    }
    for (const ua of [UA.chromeEscritorio, UA.androidChrome, UA.iphoneSafari]) {
        assert.equal(esNavegadorInterno(ua), false, ua);
    }
});

test('abreEnPestanaNueva solo en escritorio', () => {
    assert.equal(abreEnPestanaNueva(UA.chromeEscritorio), true);
    assert.equal(abreEnPestanaNueva(UA.safariEscritorio), true);
    assert.equal(abreEnPestanaNueva(UA.androidChrome), false);
    assert.equal(abreEnPestanaNueva(UA.iphoneSafari), false);
    assert.equal(abreEnPestanaNueva(UA.instagramAndroid), false);
});

/* ─── URL ────────────────────────────────────────────────────────────────────── */

test('urlDeWhatsApp: celular conserva el deep link whatsapp://', () => {
    assert.equal(urlDeWhatsApp(NUMERO, 'Hola', UA.androidChrome), `whatsapp://send?phone=${NUMERO}&text=Hola`);
    assert.equal(urlDeWhatsApp(NUMERO, 'Hola', UA.iphoneSafari), `whatsapp://send?phone=${NUMERO}&text=Hola`);
});

test('urlDeWhatsApp: escritorio usa wa.me', () => {
    assert.equal(urlDeWhatsApp(NUMERO, 'Hola', UA.chromeEscritorio), `https://wa.me/${NUMERO}?text=Hola`);
    assert.equal(urlDeWhatsApp(NUMERO, 'Hola', UA.safariEscritorio), `https://wa.me/${NUMERO}?text=Hola`);
});

test('urlDeWhatsApp: los navegadores internos de Instagram y Facebook usan wa.me, no whatsapp://', () => {
    for (const ua of [UA.instagramAndroid, UA.instagramIphone, UA.facebookIphone, UA.facebookAndroid]) {
        assert.equal(urlDeWhatsApp(NUMERO, 'Hola', ua), `https://wa.me/${NUMERO}?text=Hola`, ua);
    }
});

/* ─── Codificación ───────────────────────────────────────────────────────────── */

test('codificarMensaje codifica saltos de línea, emojis y caracteres reservados', () => {
    assert.equal(
        codificarMensaje('Camión ×2 & 100% #1 🎉\nlinea 2'),
        'Cami%C3%B3n%20%C3%972%20%26%20100%25%20%231%20%F0%9F%8E%89%0Alinea%202'
    );
});

test('codificarMensaje no lanza con un surrogate suelto y conserva los pares válidos', () => {
    const emojiCortado = 'Hola \uD83C'; // mitad de un emoji
    assert.throws(() => encodeURIComponent(emojiCortado), URIError);
    assert.doesNotThrow(() => codificarMensaje(emojiCortado));
    assert.equal(codificarMensaje(emojiCortado), 'Hola%20%EF%BF%BD');

    assert.equal(quitarSurrogatesSueltos('\uDF89 ok 🎉 \uD83C'), '\uFFFD ok 🎉 \uFFFD');
    assert.equal(codificarMensaje('🎉'), '%F0%9F%8E%89');
});

test('urlDeWhatsApp no lanza con texto malformado', () => {
    assert.doesNotThrow(() => urlDeWhatsApp(NUMERO, 'Pedido \uD83C', UA.androidChrome));
});

/* ─── Mensaje del pedido ─────────────────────────────────────────────────────── */

test('el mensaje arranca con «Pedido #N»', () => {
    const mensaje = buildOrderMessage(pedidoCon(productos(1)));
    assert.ok(mensaje.startsWith('*Pedido #4821*'), mensaje.split('\n')[0]);
});

test('sin N° de pedido (el central no respondió) conserva el título de siempre', () => {
    const mensaje = buildOrderMessage(pedidoCon(productos(1), { numero: null }));
    assert.ok(mensaje.startsWith('*Nuevo Pedido Web - Chisperío*'));
    assert.ok(!mensaje.includes('Pedido #'));
});

test('capa 1: hasta el límite sale el mensaje completo, con variantes y extras', () => {
    const mensaje = buildOrderMessage(pedidoCon(productos(2)));
    assert.ok(mensaje.length <= LIMITE_MENSAJE_COMPLETO, `largo ${mensaje.length}`);
    assert.match(mensaje, /Color: Rosa Fucsia Brillante/);
    assert.match(mensaje, /Personalización: "Feliz cumple Valentina & Mateo #1 100%"/);
    assert.match(mensaje, /Subtotal:/);
    assert.match(mensaje, /Nombre: María José Fernández/);
});

test('capa 2: pasado el límite, una línea corta por ítem sin variantes ni extras', () => {
    const items = [...productos(6), combo(1)];
    const completo = buildOrderMessage(pedidoCon(items), { completo: Infinity });
    assert.ok(completo.length > LIMITE_MENSAJE_COMPLETO, 'el caso de prueba debería pasar el límite');

    const mensaje = buildOrderMessage(pedidoCon(items));
    assert.ok(mensaje.startsWith('*Pedido #4821*'));
    assert.match(mensaje, /^• 3 × Pistola de Confeti/m);
    assert.match(mensaje, /^• 2 × Combo Fiesta Total/m);
    assert.ok(!mensaje.includes('Color:'), 'sin variantes');
    assert.ok(!mensaje.includes('Personalización'), 'sin extras');
    assert.ok(!mensaje.includes('Incluye:'), 'sin componentes de combo');
    assert.match(mensaje, /Total: .*900\.000.* ARS/);
    assert.match(mensaje, /Nombre: María José Fernández/);
    assert.match(mensaje, /Teléfono: 11 2345-6789/);
    assert.match(mensaje, /Detalle completo en el pedido #4821\./);
    assert.ok(mensaje.length <= LIMITE_MENSAJE_COMPACTO, `largo ${mensaje.length}`);
    assert.ok(mensaje.length < completo.length);
});

test('capa 3: si ni el compacto entra, resumen con N°, nombre, teléfono, total y «ver detalle»', () => {
    const mensaje = buildOrderMessage(pedidoCon(productos(40)));
    assert.deepEqual(mensaje.split('\n'), [
        '*Pedido #4821* — Nuevo pedido web Chisperío',
        'Nombre: María José Fernández',
        'Teléfono: 11 2345-6789',
        mensaje.split('\n')[3],
        'Ver detalle en el pedido #4821.',
    ]);
    assert.match(mensaje.split('\n')[3], /^\*Total: .*900\.000.* ARS\*$/);
    assert.ok(!mensaje.includes('•'), 'sin productos');
    assert.ok(mensaje.length < 300);
});

test('sin N° de pedido el resumen no aplica (no habría detalle al que remitir): queda el compacto con los productos', () => {
    const mensaje = buildOrderMessage(pedidoCon(productos(40), { numero: null }));
    assert.match(mensaje, /^• 3 × Pistola de Confeti/m);
    assert.ok(!mensaje.includes('Ver detalle'));
    assert.ok(!mensaje.includes('Detalle completo'));
});

test('los umbrales se pueden ajustar sin tocar el armado', () => {
    const pedido = pedidoCon(productos(2));
    assert.match(buildOrderMessage(pedido), /Color:/);
    assert.ok(!buildOrderMessage(pedido, { completo: 100 }).includes('Color:'));
    assert.match(buildOrderMessage(pedido, { completo: 100, compacto: 100 }), /^Ver detalle en el pedido #4821\.$/m);
});

test('el compacto recorta nombres y observaciones largas sin partir emojis', () => {
    const largo = '🎉'.repeat(200);
    const items = [...productos(6), producto(99, { titulo: largo })];
    const mensaje = buildOrderMessage(pedidoCon(items, { observaciones: '🎉'.repeat(300) }), { completo: 0, compacto: Infinity });
    assert.doesNotThrow(() => encodeURIComponent(mensaje), 'sin surrogates sueltos');
    const textoDe = (prefijo) => {
        const linea = mensaje.split('\n').find((l) => l.startsWith(prefijo));
        assert.ok(linea, `falta la línea «${prefijo}»`);
        return linea.slice(prefijo.length);
    };
    // Nombre: 59 emojis + «…» = 60 caracteres; observaciones: 199 + «…» = 200.
    const nombre = textoDe('• 3 × 🎉');
    assert.equal(Array.from(`🎉${nombre}`).length, 60);
    assert.ok(nombre.endsWith('…'));
    const observaciones = textoDe('📝 *Observaciones:* ');
    assert.equal(Array.from(observaciones).length, 200);
    assert.ok(observaciones.endsWith('…'));
});

test('tras recargar (sin datos personales guardados) el mensaje igual arranca con el N° de pedido', () => {
    const { cliente: _c, observaciones: _o, ...guardado } = pedidoCon(productos(2));
    const mensaje = buildOrderMessage(guardado);
    assert.ok(mensaje.startsWith('*Pedido #4821*'));
    assert.ok(!mensaje.includes('Nombre:') && !mensaje.includes('Teléfono:'));

    const resumen = buildOrderMessage(pedidoCon(productos(40), { cliente: undefined }));
    assert.ok(resumen.startsWith('*Pedido #4821*'));
    assert.match(resumen, /Ver detalle en el pedido #4821\./);
});

/* ─── Apertura de WhatsApp ───────────────────────────────────────────────────── */

test('abrirWhatsApp en escritorio sin pestaña previa abre wa.me con noopener', () => {
    const { llamadas } = entorno(UA.chromeEscritorio);
    abrirWhatsApp(NUMERO, 'Hola');
    assert.deepEqual(llamadas.open, [[`https://wa.me/${NUMERO}?text=Hola`, '_blank', 'noopener,noreferrer']]);
});

test('abrirWhatsApp en escritorio con pestaña previa le asigna la URL y no abre otra', () => {
    const { llamadas } = entorno(UA.safariEscritorio);
    const pestana = pestanaFalsa();
    abrirWhatsApp(NUMERO, 'Hola', { pestana });
    assert.equal(pestana.location.href, `https://wa.me/${NUMERO}?text=Hola`);
    assert.equal(llamadas.open.length, 0);
});

test('abrirWhatsApp con la pestaña previa ya cerrada por la persona no abre nada', () => {
    const { llamadas } = entorno(UA.chromeEscritorio);
    const pestana = pestanaFalsa();
    pestana.closed = true;
    abrirWhatsApp(NUMERO, 'Hola', { pestana });
    assert.equal(pestana.location.href, '');
    assert.equal(llamadas.open.length, 0);
});

test('abrirWhatsApp en celular navega con location.href al deep link, sin tocar window.open ni la pestaña', () => {
    const { ventana, llamadas } = entorno(UA.androidChrome);
    const pestana = pestanaFalsa();
    abrirWhatsApp(NUMERO, 'Hola ×2', { pestana });
    assert.equal(ventana.location.href, `whatsapp://send?phone=${NUMERO}&text=Hola%20%C3%972`);
    assert.equal(llamadas.open.length, 0);
    assert.equal(pestana.location.href, '');
});

test('abrirWhatsApp en Instagram/Facebook navega con location.href pero a wa.me', () => {
    for (const ua of [UA.instagramIphone, UA.facebookAndroid]) {
        const { ventana, llamadas } = entorno(ua);
        abrirWhatsApp(NUMERO, 'Hola');
        assert.equal(ventana.location.href, `https://wa.me/${NUMERO}?text=Hola`, ua);
        assert.equal(llamadas.open.length, 0, ua);
    }
});

test('abrirWhatsApp no lanza con un mensaje malformado', () => {
    entorno(UA.chromeEscritorio);
    assert.doesNotThrow(() => abrirWhatsApp(NUMERO, 'Pedido \uD83C'));
});

/* ─── Pestaña previa ─────────────────────────────────────────────────────────── */

test('abrirPestanaPrevia en escritorio abre una pestaña en blanco SIN noopener, anula opener y muestra «Procesando tu pedido…»', () => {
    const pestana = pestanaFalsa();
    const { llamadas } = entorno(UA.chromeEscritorio, { openDevuelve: pestana });

    assert.equal(abrirPestanaPrevia(), pestana);
    assert.deepEqual(llamadas.open, [['', '_blank']]);
    assert.equal(pestana.opener, null);
    assert.equal(pestana.document.title, 'Procesando tu pedido…');
    assert.equal(pestana.document.body.textContent, 'Procesando tu pedido…');
});

test('abrirPestanaPrevia devuelve null si el navegador bloqueó la ventana', () => {
    const { llamadas } = entorno(UA.safariEscritorio, { openDevuelve: null });
    assert.equal(abrirPestanaPrevia(), null);
    assert.equal(llamadas.open.length, 1);
});

test('abrirPestanaPrevia no hace nada en celular ni en los navegadores internos', () => {
    for (const ua of [UA.androidChrome, UA.iphoneSafari, UA.instagramAndroid, UA.facebookIphone]) {
        const { llamadas } = entorno(ua, { openDevuelve: pestanaFalsa() });
        assert.equal(abrirPestanaPrevia(), null, ua);
        assert.equal(llamadas.open.length, 0, ua);
    }
});

test('abrirPestanaPrevia sobrevive a una pestaña que no deja escribir su contenido', () => {
    const pestana = pestanaFalsa();
    Object.defineProperty(pestana, 'document', {
        get() {
            throw new Error('sin acceso');
        },
    });
    entorno(UA.chromeEscritorio, { openDevuelve: pestana });
    assert.equal(abrirPestanaPrevia(), pestana);
});

test('cerrarPestanaPrevia cierra la pestaña y tolera null o errores', () => {
    const pestana = pestanaFalsa();
    cerrarPestanaPrevia(pestana);
    assert.equal(pestana.cerrada, 1);
    assert.doesNotThrow(() => cerrarPestanaPrevia(null));
    assert.doesNotThrow(() =>
        cerrarPestanaPrevia({
            close() {
                throw new Error('ya cerrada');
            },
        })
    );
});

test('el flujo del checkout: pestaña previa → el pedido falla → se cierra y no se abre WhatsApp', () => {
    const pestana = pestanaFalsa();
    const { llamadas } = entorno(UA.chromeEscritorio, { openDevuelve: pestana });

    const previa = abrirPestanaPrevia();
    cerrarPestanaPrevia(previa); // el POST devolvió un error

    assert.equal(pestana.closed, true);
    assert.equal(pestana.location.href, '');
    assert.equal(llamadas.open.length, 1, 'solo la pestaña previa, nada de WhatsApp');
});
