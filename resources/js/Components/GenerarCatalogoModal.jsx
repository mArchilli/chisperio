import { useEffect, useState } from 'react';
import Modal from '@/Components/Modal';

const PRECIO_EJEMPLO = 10000;

// Los mismos límites que valida el servidor: ajuste entre -90 y 100.
const TIPOS = [
    { key: 'descuento', label: 'Descuento', maximo: 90 },
    { key: 'aumento', label: 'Aumento', maximo: 100 },
];

const FORMATOS = [
    { key: 'celular', label: 'Celular (recomendado para WhatsApp)' },
    { key: 'a4', label: 'A4 (para imprimir)' },
];

const pesos = (valor) => `$${new Intl.NumberFormat('es-AR').format(valor)}`;

const claseEtiqueta = 'mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-500';
const claseCampo =
    'block w-full rounded-xl border-gray-300 shadow-sm focus:border-[#6000ca] focus:ring focus:ring-[#6000ca] focus:ring-opacity-50';

/**
 * Opciones del catálogo imprimible. Envía un formulario GET nativo a otra pestaña (no es una visita de Inertia): el
 * ajuste solo afecta a lo que se imprime, no cambia ningún precio.
 */
export default function GenerarCatalogoModal({ show, onClose }) {
    const [formato, setFormato] = useState('celular');
    const [tipo, setTipo] = useState('descuento');
    const [porcentaje, setPorcentaje] = useState('0');
    const [mostrarLeyenda, setMostrarLeyenda] = useState(true);
    const [validoHasta, setValidoHasta] = useState('');

    // Cada vez que se abre arranca en formato celular y precios de lista, sin heredar lo elegido antes.
    useEffect(() => {
        if (!show) return;
        setFormato('celular');
        setTipo('descuento');
        setPorcentaje('0');
        setMostrarLeyenda(true);
        setValidoHasta('');
    }, [show]);

    const { maximo } = TIPOS.find(({ key }) => key === tipo);
    const numero = Number(porcentaje || 0);
    const valido = numero >= 0 && numero <= maximo;
    const ajuste = tipo === 'descuento' && numero > 0 ? -numero : numero;
    const ejemplo = Math.round(PRECIO_EJEMPLO + (PRECIO_EJEMPLO / 100) * ajuste);

    return (
        <Modal show={show} onClose={onClose} maxWidth="md">
            {/* Con el selector de formato el panel es alto: en pantallas bajas se desplaza por dentro. */}
            <form
                method="get"
                action={route('productos.catalogo')}
                target="_blank"
                rel="noopener"
                // Se cierra después de que el navegador haya enviado el formulario: si se desmonta antes, no se envía.
                onSubmit={() => setTimeout(onClose, 0)}
                className="max-h-[90vh] space-y-4 overflow-y-auto p-5 sm:p-6"
            >
                <div>
                    <h3 className="text-lg font-bold text-gray-900">Generar catálogo</h3>
                    <p className="mt-0.5 text-sm text-gray-500">
                        Lista de precios para imprimir o guardar como PDF. El ajuste no cambia los precios de la tienda.
                    </p>
                </div>

                <fieldset>
                    <legend className={claseEtiqueta}>Formato</legend>
                    <div className="space-y-2">
                        {FORMATOS.map(({ key, label }) => (
                            <label
                                key={key}
                                className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${
                                    formato === key ? 'border-[#6000ca] bg-[#6000ca]/[0.07] text-[#6000ca]' : 'border-gray-200 text-gray-700 hover:bg-gray-50'
                                }`}
                            >
                                <input
                                    type="radio"
                                    name="formato"
                                    value={key}
                                    checked={formato === key}
                                    onChange={() => setFormato(key)}
                                    className="h-4 w-4 border-gray-300 text-[#6000ca] focus:ring-[#6000ca]"
                                />
                                {label}
                            </label>
                        ))}
                    </div>
                </fieldset>

                <div>
                    <span className={claseEtiqueta}>Tipo de ajuste</span>
                    <div className="inline-flex rounded-xl bg-gray-100 p-1">
                        {TIPOS.map(({ key, label }) => (
                            <button
                                key={key}
                                type="button"
                                aria-pressed={tipo === key}
                                onClick={() => setTipo(key)}
                                className={`rounded-lg px-4 py-2 text-sm font-semibold transition-all ${
                                    tipo === key ? 'bg-white text-[#6000ca] shadow' : 'text-gray-500 hover:text-gray-700'
                                }`}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                </div>

                <div>
                    <label htmlFor="catalogo-porcentaje" className={claseEtiqueta}>
                        Porcentaje
                    </label>
                    <input
                        id="catalogo-porcentaje"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        max={maximo}
                        step="0.01"
                        value={porcentaje}
                        onChange={(e) => setPorcentaje(e.target.value)}
                        className={claseCampo}
                    />
                    <input type="hidden" name="ajuste" value={ajuste} />
                    <p className={`mt-1.5 text-sm ${valido ? 'text-gray-600' : 'font-semibold text-red-600'}`} aria-live="polite">
                        {valido
                            ? `Un producto de ${pesos(PRECIO_EJEMPLO)} quedaría en ${pesos(ejemplo)}`
                            : `El porcentaje tiene que estar entre 0 y ${maximo}.`}
                    </p>
                </div>

                {tipo === 'descuento' && (
                    <label className="flex items-center gap-2 text-sm text-gray-700">
                        <input
                            type="checkbox"
                            checked={mostrarLeyenda}
                            onChange={(e) => setMostrarLeyenda(e.target.checked)}
                            className="h-4 w-4 rounded border-gray-300 text-[#6000ca] focus:ring-[#6000ca]"
                        />
                        Mostrar la leyenda del descuento en el encabezado
                    </label>
                )}
                {tipo === 'descuento' && !mostrarLeyenda && <input type="hidden" name="leyenda" value="0" />}

                <div>
                    <label htmlFor="catalogo-valido-hasta" className={claseEtiqueta}>
                        Válido hasta (opcional)
                    </label>
                    <input
                        id="catalogo-valido-hasta"
                        type="date"
                        name="valido_hasta"
                        value={validoHasta}
                        onChange={(e) => setValidoHasta(e.target.value)}
                        className={claseCampo}
                    />
                </div>

                <div className="flex justify-end gap-2 pt-1">
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                    >
                        Cancelar
                    </button>
                    <button
                        type="submit"
                        disabled={!valido}
                        className="rounded-xl bg-[#6000ca] px-5 py-2.5 text-sm font-semibold text-white shadow-lg hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                        Generar
                    </button>
                </div>
            </form>
        </Modal>
    );
}
