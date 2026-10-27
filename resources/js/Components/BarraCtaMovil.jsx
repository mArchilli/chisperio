const formatPrice = (price) =>
    new Intl.NumberFormat('es-AR', {
        style: 'currency',
        currency: 'ARS',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
    }).format(price);

/**
 * Barra fija al pie de la pantalla en mobile (< lg): el total y la acción principal (pasar al checkout / enviar el pedido) siempre a
 * la vista, sin tener que bajar hasta el final del resumen. Respeta el área segura del dispositivo (barra de gestos de iOS). A partir
 * de lg no se dibuja: ahí el resumen es lateral y su botón ya queda a la vista.
 *
 * `children` es el botón (o link) principal; `nota` un aviso corto arriba del total (p. ej. por qué el botón está bloqueado).
 * La página que la use tiene que dejar espacio abajo: ver ESPACIO_BARRA_CTA_MOVIL.
 */
export const ESPACIO_BARRA_CTA_MOVIL = <div className="h-28 bg-[#1c1b1b] lg:hidden" aria-hidden="true" />;

export default function BarraCtaMovil({ total, nota = null, children }) {
    return (
        <div
            className="fixed inset-x-0 bottom-0 z-40 border-t border-black/[0.08] bg-white/95 px-4 pt-3 shadow-[0_-14px_32px_-20px_rgba(28,27,27,0.55)] backdrop-blur lg:hidden"
            style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
        >
            {nota && <p className="mb-2 text-center text-[11px] font-semibold leading-snug text-[#ba1a1a]">{nota}</p>}
            <div className="flex items-center gap-4">
                <div className="flex-shrink-0">
                    <p className="text-[9px] font-extrabold uppercase tracking-[0.14em] text-[#4b4356]">Total</p>
                    <p className="text-xl font-black leading-tight tracking-tight text-[#6000ca]">{formatPrice(total)}</p>
                </div>
                <div className="min-w-0 flex-1">{children}</div>
            </div>
        </div>
    );
}
