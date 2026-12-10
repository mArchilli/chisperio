import { useState } from 'react';

const formatPrice = (price) =>
    new Intl.NumberFormat('es-AR', {
        style: 'currency',
        currency: 'ARS',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
    }).format(price);

/**
 * Input para cargar un código de descuento + estado "aplicado". Compartido entre
 * Carrito.jsx y Checkout.jsx (quien entra directo al checkout sin pasar por el
 * carrito también tiene que poder cargar un código acá).
 */
export default function CodigoDescuentoBlock({
    codigoAplicado,
    descuentoInfo,
    montoDescuento,
    validando,
    onAplicar,
    onQuitar,
    compacto = false,
    inputId = 'codigo-descuento',
    appearance = 'default',
}) {
    const checkout = appearance === 'checkout';
    const [inputValue, setInputValue] = useState('');
    const mostrarError = !codigoAplicado && descuentoInfo && !descuentoInfo.valido;

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!inputValue.trim() || validando) return;
        onAplicar(inputValue);
    };

    if (codigoAplicado) {
        return (
            <div
                className={`flex items-center justify-between gap-3 border border-[#1c8a4c]/20 bg-[#1c8a4c]/5 ${
                    checkout ? 'mb-5 rounded-md p-3' : compacto ? 'mb-3 rounded-xl p-3' : 'mb-5 rounded-[1.5rem] p-4'
                }`}
            >
                <div className="min-w-0">
                    <p className={checkout ? 'text-xs font-medium text-[#008744]' : 'text-[9px] font-extrabold uppercase tracking-[0.14em] text-[#1c8a4c]'}>
                        Código aplicado
                    </p>
                    <p className={`truncate text-sm text-[#1c1b1b] ${checkout ? 'font-medium' : 'font-black'}`}>
                        {codigoAplicado} <span className="font-medium text-[#1c8a4c]">(-{formatPrice(montoDescuento)})</span>
                    </p>
                </div>
                <button
                    type="button"
                    onClick={onQuitar}
                    className={checkout ? 'min-h-11 shrink-0 px-1 text-sm text-[#6000ca] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6000ca]' : 'flex-shrink-0 text-xs font-extrabold uppercase tracking-wide text-[#6000ca] hover:underline'}
                >
                    Quitar
                </button>
            </div>
        );
    }

    return (
        <form onSubmit={handleSubmit} className={compacto ? 'mb-3' : 'mb-5'}>
            <label htmlFor={inputId} className={checkout ? 'mb-2 block text-sm text-[#1c1b1b]' : 'mb-2 block text-[9px] font-extrabold uppercase tracking-[0.14em] text-[#81788a]'}>
                ¿Tenés un código de descuento?
            </label>
            <div className="flex gap-2">
                <input
                    id={inputId}
                    type="text"
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value.toUpperCase())}
                    placeholder="Ej: VERANO10"
                    aria-invalid={Boolean(mostrarError)}
                    aria-describedby={mostrarError ? `${inputId}-error` : undefined}
                    className={checkout ? 'h-12 min-w-0 flex-1 rounded-md border border-black/25 bg-white px-3 text-base text-[#1c1b1b] placeholder:text-[#737373] focus:border-[#6000ca] focus:outline-none focus:ring-2 focus:ring-[#6000ca]/20' : `min-w-0 flex-1 rounded-full border border-black/[0.08] bg-[#f7f6f9] px-4 text-base font-semibold text-[#1c1b1b] focus:border-[#6000ca] focus:outline-none focus:ring-2 focus:ring-[#6000ca]/20 ${compacto ? 'py-2' : 'py-2.5'}`}
                />
                <button
                    type="submit"
                    disabled={validando || !inputValue.trim()}
                    className={checkout ? 'min-h-12 shrink-0 rounded-md bg-[#6000ca]/[0.08] px-3 text-sm font-semibold text-[#6000ca] hover:bg-[#6000ca]/[0.14] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6000ca] disabled:cursor-not-allowed disabled:bg-[#f5f5f5] disabled:text-[#737373]' : 'flex-shrink-0 rounded-full bg-[#6000ca] px-5 py-2.5 text-xs font-extrabold uppercase tracking-wide text-white transition-all hover:bg-[#4f00a8] disabled:cursor-not-allowed disabled:opacity-40'}
                >
                    {validando ? 'Validando…' : 'Aplicar'}
                </button>
            </div>
            {mostrarError && (
                <p id={`${inputId}-error`} role="alert" className="mt-2 text-xs font-semibold text-[#ba1a1a]">{descuentoInfo.motivo}</p>
            )}
        </form>
    );
}
