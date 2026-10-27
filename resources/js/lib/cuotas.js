import { calcular } from '@/lib/recargoPago';

/**
 * Lo que la web informa de las cuotas con tarjeta a partir de los planes activos (`planesPagoTarjeta`, compartidos por
 * HandleInertiaRequests: id/nombre/cuotas/recargo_porcentaje). No hay una forma de pago elegida: los planes solo se muestran como
 * información y el medio de pago se coordina por WhatsApp.
 */

/** Los planes de menor a mayor cantidad de cuotas. */
export const planesPorCuotas = (planes) => [...(planes ?? [])].sort((a, b) => a.cuotas - b.cuotas);

/** El plan de más cuotas (`null` si no hay planes). */
export const planConMasCuotas = (planes) => planesPorCuotas(planes).at(-1) ?? null;

/** Cuotas del plan más largo (`0` si no hay planes). */
export const maxCuotas = (planes) => planConMasCuotas(planes)?.cuotas ?? 0;

/** Cada plan con lo que implica para `total`: recargo, total con recargo y monto por cuota. */
export const detalleCuotas = (total, planes) =>
    planesPorCuotas(planes).map((plan) => ({ plan, ...calcular(total, plan) }));
