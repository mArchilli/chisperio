<?php

namespace App\Services;

use App\Enums\EstadoPedido;
use App\Enums\Sucursal;
use App\Models\Pedido;
use App\Models\PedidoItem;
use App\Support\ZonaHoraria;
use Illuminate\Support\Carbon;

/**
 * Métricas de un mes calendario ARGENTINO para el panel (`/admin/metricas`). TODAS las cifras salen de la base con
 * COUNT / SUM / GROUP BY: no se cargan pedidos en memoria para sumarlos en PHP.
 *
 * Qué fecha usa cada cifra (la pantalla lo indica en cada tarjeta):
 *  - Pedidos, Pendientes, Cancelados, la barra de estados y «Otros estados»: FECHA DE CREACIÓN (`created_at`), con el estado
 *    ACTUAL del pedido. Es el conjunto de pedidos hechos en el mes, así que los estados suman el total.
 *  - Despachados: FECHA DE DESPACHO (`despachado_at`), solo pedidos que hoy siguen en `despachado`. Los despachados sin esa
 *    fecha no se pueden ubicar en ningún mes y se informan aparte (`sin_fecha`).
 *  - Ventas, ticket promedio, recargo, top de productos y combos, sucursales y medios de pago: el conjunto
 *    `Pedido::ventasEntre()` de siempre (despachados de la web sola por `created_at`; los del Central por `confirmado_at`).
 *
 * Monto de venta = `pedidos.total` (subtotal menos descuento): SIN el recargo por cuotas ni el envío, y sin cancelados ni
 * pendientes. El recargo cobrado se informa aparte (`ventas.recargo`) y NO se suma a las ventas.
 *
 * Ni cancelados ni anulados suman a ventas, al ticket ni a los tops; la equivalencia de los estados del Central
 * (confirmado, empaquetado, entregado, anulado) con «despachado» no se decide acá: van a «Otros estados».
 */
class MetricasMensualesService
{
    /** Estados con tarjeta propia; el resto se agrupa en «Otros estados». */
    private const ESTADOS_PRINCIPALES = ['pendiente', 'despachado', 'cancelado'];

    private const ORDEN_ESTADOS = ['pendiente', 'despachado', 'cancelado', 'confirmado', 'empaquetado', 'entregado', 'anulado'];

    /**
     * @param  string  $mes  "YYYY-MM"
     * @return array<string, mixed>
     */
    public function calcular(string $mes): array
    {
        $inicioLocal = ZonaHoraria::enZonaLocal("{$mes}-01")->startOfMonth();
        [$inicio, $fin] = ZonaHoraria::rangoDelMes($inicioLocal);
        [$inicioAnt, $finAnt] = ZonaHoraria::rangoDelMes($inicioLocal->copy()->subMonthNoOverflow());

        $actual = $this->resumenDelMes($inicio, $fin);
        $anterior = $this->resumenDelMes($inicioAnt, $finAnt);

        $ventas = $actual['ventas'];
        $ventasAnt = $anterior['ventas'];

        $ticket = $ventas['cantidad'] > 0 ? round($ventas['monto'] / $ventas['cantidad'], 2) : 0.0;
        $ticketAnt = $ventasAnt['cantidad'] > 0 ? round($ventasAnt['monto'] / $ventasAnt['cantidad'], 2) : 0.0;

        $pedidos = $actual['pedidos'];
        $vacio = $pedidos === 0 && $ventas['cantidad'] === 0 && $actual['despachados'] === 0;

        return [
            'vacio' => $vacio,
            'resumen' => [
                'ventas' => $this->comparar($ventas['monto'], $ventasAnt['monto']) + [
                    'cantidad' => $ventas['cantidad'],
                    'recargo' => $ventas['recargo'],
                    'ventas_con_tarjeta' => $ventas['con_tarjeta'],
                ],
                'pedidos' => $this->comparar($pedidos, $anterior['pedidos']),
                'despachados' => $this->comparar($actual['despachados'], $anterior['despachados']) + [
                    // Global (no depende del mes): despachados que no tienen `despachado_at` y no entran en ningún mes.
                    'sin_fecha' => $this->despachadosSinFecha(),
                ],
                'pendientes' => $this->comparar($actual['estados']['pendiente'] ?? 0, $anterior['estados']['pendiente'] ?? 0),
                'cancelados' => $this->comparar($actual['estados']['cancelado'] ?? 0, $anterior['estados']['cancelado'] ?? 0) + [
                    'tasa_pct' => $pedidos > 0 ? round((($actual['estados']['cancelado'] ?? 0) / $pedidos) * 100, 1) : null,
                ],
                'ticket_promedio' => $this->comparar($ticket, $ticketAnt),
            ],
            'estados' => $this->estadosDelMes($actual['estados']),
            'pendientes_global' => $this->pendientesGlobal(),
            'hoy' => $this->hoy(),
            'serie' => $vacio ? [] : $this->serieDiaria($inicio, $fin, $inicioLocal),
            'top_productos' => $vacio ? [] : $this->topItems($inicio, $fin, combos: false),
            'top_combos' => $vacio ? [] : $this->topItems($inicio, $fin, combos: true),
            'por_sucursal' => $vacio ? [] : $this->porSucursal($inicio, $fin),
            'por_pago' => $vacio ? [] : $this->porPago($inicio, $fin),
        ];
    }

    /**
     * @return array{pedidos: int, estados: array<string, int>, despachados: int, ventas: array{cantidad: int, monto: float, recargo: float, con_tarjeta: int}}
     */
    private function resumenDelMes(Carbon $inicio, Carbon $fin): array
    {
        $estados = Pedido::query()
            ->whereBetween('created_at', [$inicio, $fin])
            ->toBase()
            ->selectRaw('estado, COUNT(*) as cantidad')
            ->groupBy('estado')
            ->pluck('cantidad', 'estado')
            ->map(fn ($cantidad) => (int) $cantidad)
            ->all();

        $despachados = Pedido::query()
            ->where('estado', EstadoPedido::Despachado->value)
            ->whereBetween('despachado_at', [$inicio, $fin])
            ->count();

        $ventas = Pedido::ventasEntre($inicio, $fin)
            ->toBase()
            ->selectRaw('COUNT(*) as cantidad, COALESCE(SUM(total), 0) as monto, COALESCE(SUM(recargo_monto), 0) as recargo, COUNT(plan_pago_nombre) as con_tarjeta')
            ->first();

        return [
            'pedidos' => array_sum($estados),
            'estados' => $estados,
            'despachados' => $despachados,
            'ventas' => [
                'cantidad' => (int) $ventas->cantidad,
                'monto' => (float) $ventas->monto,
                'recargo' => (float) $ventas->recargo,
                'con_tarjeta' => (int) $ventas->con_tarjeta,
            ],
        ];
    }

    /** @return array{actual: int|float, anterior: int|float, variacion_pct: float|null} */
    private function comparar(int|float $actual, int|float $anterior): array
    {
        return [
            'actual' => $actual,
            'anterior' => $anterior,
            // null: el mes anterior estuvo en cero y no hay base para un porcentaje.
            'variacion_pct' => $anterior > 0 ? round((($actual - $anterior) / $anterior) * 100, 1) : null,
        ];
    }

    /**
     * Estado ACTUAL de los pedidos creados en el mes (la barra de proporción). Solo los que tienen pedidos.
     *
     * @param  array<string, int>  $conteos
     * @return array<int, array{clave: string, label: string, cantidad: int, principal: bool}>
     */
    private function estadosDelMes(array $conteos): array
    {
        $lista = [];

        foreach (self::ORDEN_ESTADOS as $clave) {
            $cantidad = $conteos[$clave] ?? 0;

            if ($cantidad > 0) {
                $lista[] = [
                    'clave' => $clave,
                    'label' => EstadoPedido::from($clave)->label(),
                    'cantidad' => $cantidad,
                    'principal' => in_array($clave, self::ESTADOS_PRINCIPALES, true),
                ];
            }
        }

        return $lista;
    }

    private function despachadosSinFecha(): int
    {
        return Pedido::query()
            ->where('estado', EstadoPedido::Despachado->value)
            ->whereNull('despachado_at')
            ->count();
    }

    /**
     * Todos los pendientes de hoy, de cualquier mes: no depende del mes que se está mirando.
     *
     * @return array{cantidad: int, mas_viejo_dias: int|null, mas_viejo_desde: string|null}
     */
    private function pendientesGlobal(): array
    {
        $fila = Pedido::pendientes()
            ->toBase()
            ->selectRaw('COUNT(*) as cantidad, MIN(created_at) as mas_viejo')
            ->first();

        $cantidad = (int) $fila->cantidad;

        if ($cantidad === 0 || $fila->mas_viejo === null) {
            return ['cantidad' => $cantidad, 'mas_viejo_dias' => null, 'mas_viejo_desde' => null];
        }

        // Lo guardado está en la zona de la base: se lo interpreta ahí (no en la del servidor) antes de comparar con ahora.
        $creado = Carbon::parse($fila->mas_viejo, config('app.timezone'));

        return [
            'cantidad' => $cantidad,
            'mas_viejo_dias' => max(0, (int) floor($creado->diffInDays(Carbon::now(), false))),
            'mas_viejo_desde' => ZonaHoraria::aLocal($creado)->toDateString(),
        ];
    }

    /** @return array{fecha: string, pedidos: int, ventas: float} Pedidos hechos y ventas del día argentino de hoy. */
    private function hoy(): array
    {
        $ahora = ZonaHoraria::ahora();
        [$inicio, $fin] = ZonaHoraria::rangoDelDia($ahora);

        return [
            'fecha' => $ahora->toDateString(),
            'pedidos' => Pedido::query()->whereBetween('created_at', [$inicio, $fin])->count(),
            'ventas' => (float) Pedido::ventasEntre($inicio, $fin)->sum('total'),
        ];
    }

    /**
     * Un punto por día argentino del mes: pedidos hechos (por creación) y monto de ventas (por fecha de venta). El día se
     * calcula en SQL con el desfase horario, no en PHP.
     *
     * @return array<int, array{fecha: string, pedidos: int, ventas: float}>
     */
    private function serieDiaria(Carbon $inicio, Carbon $fin, Carbon $inicioLocal): array
    {
        $diaCreacion = ZonaHoraria::sqlDiaLocal('created_at', $inicioLocal);
        // La fecha de la venta: confirmación para los pedidos del Central, creación para los de siempre (Pedido::fechaDeVenta).
        $diaVenta = ZonaHoraria::sqlDiaLocal('CASE WHEN rukoz_ref IS NULL THEN created_at ELSE confirmado_at END', $inicioLocal);

        $pedidos = Pedido::query()
            ->whereBetween('created_at', [$inicio, $fin])
            ->toBase()
            ->selectRaw("{$diaCreacion} as dia, COUNT(*) as cantidad")
            ->groupByRaw($diaCreacion)
            ->pluck('cantidad', 'dia');

        $ventas = Pedido::ventasEntre($inicio, $fin)
            ->toBase()
            ->selectRaw("{$diaVenta} as dia, COALESCE(SUM(total), 0) as monto")
            ->groupByRaw($diaVenta)
            ->pluck('monto', 'dia');

        $serie = [];

        for ($dia = $inicioLocal->copy(); $dia->month === $inicioLocal->month; $dia->addDay()) {
            $fecha = $dia->toDateString();

            $serie[] = [
                'fecha' => $fecha,
                'pedidos' => (int) ($pedidos[$fecha] ?? 0),
                'ventas' => (float) ($ventas[$fecha] ?? 0),
            ];
        }

        return $serie;
    }

    /**
     * Más vendidos del mes, sobre el MISMO conjunto de ventas (sin cancelados, anulados ni pendientes). Productos sueltos o
     * combos por separado. El monto es el de las líneas, antes de descuentos y recargos.
     *
     * @return array<int, array{nombre: string, unidades: int, monto: float}>
     */
    private function topItems(Carbon $inicio, Carbon $fin, bool $combos): array
    {
        $consulta = PedidoItem::query()
            ->whereIn('pedido_id', Pedido::ventasEntre($inicio, $fin)->select('pedidos.id'))
            ->toBase()
            ->selectRaw('titulo, SUM(cantidad) as unidades, SUM(subtotal) as monto');

        $consulta = $combos
            ? $consulta->whereNotNull('combo_id')->groupBy('combo_id', 'titulo')
            : $consulta->whereNull('combo_id')->groupBy('producto_id', 'titulo');

        return $consulta
            ->orderByDesc('unidades')
            ->orderByDesc('monto')
            ->limit(10)
            ->get()
            ->map(fn ($fila) => [
                'nombre' => $fila->titulo,
                'unidades' => (int) $fila->unidades,
                'monto' => (float) $fila->monto,
            ])
            ->all();
    }

    /** @return array<int, array{nombre: string, cantidad: int, monto: float}> */
    private function porSucursal(Carbon $inicio, Carbon $fin): array
    {
        return Pedido::ventasEntre($inicio, $fin)
            ->toBase()
            ->selectRaw('sucursal, COUNT(*) as cantidad, COALESCE(SUM(total), 0) as monto')
            ->groupBy('sucursal')
            ->orderByDesc('monto')
            ->get()
            ->map(fn ($fila) => [
                'nombre' => Sucursal::tryFrom((string) $fila->sucursal)?->label() ?? ((string) $fila->sucursal ?: 'Sin sucursal'),
                'cantidad' => (int) $fila->cantidad,
                'monto' => (float) $fila->monto,
            ])
            ->all();
    }

    /**
     * Ventas por plan de tarjeta. «Sin plan de tarjeta» junta todo lo que no eligió tarjeta con cuotas (efectivo,
     * transferencia, etc.): el pedido no guarda cuál fue.
     *
     * @return array<int, array{nombre: string, tarjeta: bool, cantidad: int, monto: float, recargo: float}>
     */
    private function porPago(Carbon $inicio, Carbon $fin): array
    {
        return Pedido::ventasEntre($inicio, $fin)
            ->toBase()
            ->selectRaw('plan_pago_nombre, plan_pago_cuotas, COUNT(*) as cantidad, COALESCE(SUM(total), 0) as monto, COALESCE(SUM(recargo_monto), 0) as recargo')
            ->groupBy('plan_pago_nombre', 'plan_pago_cuotas')
            ->orderByDesc('monto')
            ->get()
            ->map(fn ($fila) => [
                'nombre' => $fila->plan_pago_nombre === null
                    ? 'Sin plan de tarjeta'
                    : $fila->plan_pago_nombre.($fila->plan_pago_cuotas ? " · {$fila->plan_pago_cuotas} cuotas" : ''),
                'tarjeta' => $fila->plan_pago_nombre !== null,
                'cantidad' => (int) $fila->cantidad,
                'monto' => (float) $fila->monto,
                'recargo' => (float) $fila->recargo,
            ])
            ->all();
    }
}
