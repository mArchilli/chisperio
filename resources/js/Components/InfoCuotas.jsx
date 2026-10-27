import { usePage } from '@inertiajs/react';
import { ChevronDown } from 'lucide-react';
import { detalleCuotas, planConMasCuotas } from '@/lib/cuotas';

const formatPrice = (price) =>
    new Intl.NumberFormat('es-AR', {
        style: 'currency',
        currency: 'ARS',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
    }).format(price);

const formatPercent = (valor) => `${parseFloat(Number(valor).toFixed(2))}%`;

const textoCuotas = (cuotas) => `${cuotas} ${Number(cuotas) === 1 ? 'cuota' : 'cuotas'}`;

/**
 * Cómo se puede pagar `total`, solo como información (no se elige nada acá; el medio de pago se coordina por WhatsApp):
 * "$X en efectivo o transferencia · o hasta N cuotas con tarjeta (con recargo)", con el detalle de cada plan plegado.
 * Lee los planes activos de `planesPagoTarjeta` (props compartidas) y calcula con lib/recargoPago.js, igual que la ficha.
 * Sin planes activos no muestra nada.
 *
 * `compacto`: tipografía más chica, para el drawer.
 */
export default function InfoCuotas({ total, compacto = false, className = '' }) {
    const { planesPagoTarjeta } = usePage().props;
    const masLargo = planConMasCuotas(planesPagoTarjeta);

    if (!masLargo) return null;

    const conRecargo = Number(masLargo.recargo_porcentaje) > 0;
    const filas = detalleCuotas(total, planesPagoTarjeta);

    return (
        <div className={`${compacto ? 'text-xs' : 'text-sm'} ${className}`}>
            <p className="leading-relaxed text-[#4b4356]">
                <span className="font-extrabold text-[#1c1b1b]">{formatPrice(total)}</span> en efectivo o transferencia
                {' · '}o hasta <span className="font-bold text-[#1c1b1b]">{textoCuotas(masLargo.cuotas)}</span> con tarjeta{' '}
                <span className="whitespace-nowrap">({conRecargo ? 'con recargo' : 'sin recargo'})</span>
            </p>

            <details className="group mt-1">
                <summary className="flex min-h-9 w-fit cursor-pointer list-none items-center gap-1 font-bold text-[#6000ca] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6000ca] [&::-webkit-details-marker]:hidden">
                    Ver cuotas
                    <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <ul className="mt-1 divide-y divide-black/[0.06] rounded-xl border border-black/[0.06] bg-[#fcfbfd]">
                    {filas.map(({ plan, recargo_monto, total_con_recargo, monto_por_cuota }) => (
                        <li key={plan.id} className="flex items-baseline justify-between gap-3 px-3 py-2">
                            <span className="font-semibold text-[#1c1b1b]">
                                {textoCuotas(plan.cuotas)} de {formatPrice(monto_por_cuota)}
                            </span>
                            <span className="text-right text-[#81788a]">
                                {recargo_monto > 0
                                    ? `total ${formatPrice(total_con_recargo)} (+${formatPercent(plan.recargo_porcentaje)})`
                                    : 'sin recargo'}
                            </span>
                        </li>
                    ))}
                </ul>
            </details>
        </div>
    );
}
