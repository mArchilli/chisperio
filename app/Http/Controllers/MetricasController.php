<?php

namespace App\Http\Controllers;

use App\Services\MetricasMensualesService;
use App\Support\ZonaHoraria;
use Illuminate\Http\Request;
use Inertia\Inertia;

/**
 * Métricas del panel, mes por mes. Las cifras las calcula `MetricasMensualesService` (todo agregado en la base; ahí está
 * escrito qué fecha usa cada una y cuál es la regla del monto de venta).
 *
 * El mes es un mes calendario ARGENTINO (ver ZonaHoraria): lo guardado está en UTC, así que un pedido hecho el 31 a las
 * 23:30 hora argentina pertenece al mes que termina aunque en la base figure ya como día 1 del mes siguiente.
 */
class MetricasController extends Controller
{
    public function index(Request $request, MetricasMensualesService $metricas)
    {
        $ahora = ZonaHoraria::ahora();
        $mesActual = $ahora->format('Y-m');

        // Un `mes` mal formado (o ausente) no es un error: se muestra el mes actual.
        $pedido = $request->query('mes');
        $mes = is_string($pedido) && preg_match('/^20\d{2}-(0[1-9]|1[0-2])$/', $pedido) === 1 ? $pedido : $mesActual;

        $inicio = ZonaHoraria::enZonaLocal("{$mes}-01");
        $siguiente = $inicio->copy()->addMonthNoOverflow()->format('Y-m');

        return Inertia::render('Admin/Metricas/Index', [
            'mes' => $mes,
            'mesActual' => $mesActual,
            'mesAnterior' => $inicio->copy()->subMonthNoOverflow()->format('Y-m'),
            // Sin «mes siguiente» desde el mes actual: no hay nada más adelante que mirar.
            'mesSiguiente' => $mes < $mesActual ? $siguiente : null,
            'esMesFuturo' => $mes > $mesActual,
            'metricas' => $metricas->calcular($mes),
        ]);
    }
}
