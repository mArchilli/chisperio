// Tests de resources/js/lib/portapapeles.js con el runner nativo de Node: `npm run test:js`.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import { copiarAlPortapapeles } from '../../resources/js/lib/portapapeles.js';

const originales = {
    navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator'),
    document: Object.getOwnPropertyDescriptor(globalThis, 'document'),
};

function definir(nombre, valor) {
    Object.defineProperty(globalThis, nombre, { value: valor, configurable: true, writable: true });
}

afterEach(() => {
    for (const [nombre, descriptor] of Object.entries(originales)) {
        if (descriptor) Object.defineProperty(globalThis, nombre, descriptor);
        else delete globalThis[nombre];
    }
});

/** `document` falso con lo justo para el textarea temporal. */
function documentoFalso({ execCommand }) {
    const registro = { agregados: 0, quitados: 0, copiado: null, comando: null };
    const area = {
        style: {},
        value: '',
        setAttribute() {},
        focus() {},
        select() {},
        setSelectionRange() {},
    };
    definir('document', {
        createElement: () => area,
        body: {
            appendChild: () => registro.agregados++,
            removeChild: () => registro.quitados++,
        },
        execCommand: (comando) => {
            registro.comando = comando;
            registro.copiado = area.value;
            return execCommand(comando);
        },
    });
    return registro;
}

test('usa navigator.clipboard cuando está disponible', async () => {
    let escrito = null;
    definir('navigator', { clipboard: { writeText: async (texto) => (escrito = texto) } });
    assert.equal(await copiarAlPortapapeles('hola'), true);
    assert.equal(escrito, 'hola');
});

test('si navigator.clipboard falla cae a execCommand con un textarea temporal que se limpia', async () => {
    definir('navigator', {
        clipboard: {
            writeText: async () => {
                throw new Error('NotAllowedError');
            },
        },
    });
    const registro = documentoFalso({ execCommand: () => true });

    assert.equal(await copiarAlPortapapeles('hola mundo'), true);
    assert.equal(registro.comando, 'copy');
    assert.equal(registro.copiado, 'hola mundo');
    assert.equal(registro.agregados, 1);
    assert.equal(registro.quitados, 1);
});

test('sin navigator.clipboard (HTTP) usa execCommand', async () => {
    definir('navigator', {});
    const registro = documentoFalso({ execCommand: () => true });
    assert.equal(await copiarAlPortapapeles('hola'), true);
    assert.equal(registro.copiado, 'hola');
});

test('devuelve false si execCommand falla o lanza, y limpia el textarea igual', async () => {
    definir('navigator', {});

    let registro = documentoFalso({ execCommand: () => false });
    assert.equal(await copiarAlPortapapeles('hola'), false);
    assert.equal(registro.quitados, 1);

    registro = documentoFalso({
        execCommand: () => {
            throw new Error('no soportado');
        },
    });
    assert.equal(await copiarAlPortapapeles('hola'), false);
    assert.equal(registro.quitados, 1);
});

test('devuelve false si no hay ningún método disponible', async () => {
    definir('navigator', {});
    delete globalThis.document;
    assert.equal(await copiarAlPortapapeles('hola'), false);
});
