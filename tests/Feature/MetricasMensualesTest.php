<?php

namespace Tests\Feature;

use App\Enums\EstadoPedido;
use App\Enums\Sucursal;
use App\Models\Combo;
use App\Models\Pedido;
use App\Models\User;
use App\Support\ZonaHoraria;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

/**
 * Métricas mensuales del admin: conteos por estado, cambio de mes, límites del mes en hora argentina (con la base en UTC y
 * en America/Argentina/Buenos_Aires), fecha de despacho, mes vacío o futuro, regla del monto de venta y filtro por mes del
 * listado de pedidos. No hay test de «pedidos que no son de la web»: hoy todos los pedidos nacen en el checkout.
 */
class MetricasMensualesTest extends TestCase
{
    use RefreshDatabase;

    protected function tearDown(): void
    {
        Carbon::setTestNow();

        parent::tearDown();
    }

    /**
     * Crea un pedido con un ítem y fija sus fechas tal cual se guardan en la base (en la zona de la base: UTC por defecto).
     *
     * @param  array<string, mixed>  $extra  columnas de `pedidos` (recargo, plan, despachado_at, etc.)
     */
    private function pedido(EstadoPedido $estado, float $total, string $creado, array $extra = [], string $titulo = 'Producto', int $cantidad = 1, ?int $comboId = null, Sucursal $sucursal = Sucursal::BuenosAires): Pedido
    {
        $despachado = $extra['despachado_at'] ?? null;
        unset($extra['despachado_at']);

        $pedido = Pedido::create($extra + [
            'cliente_nombre' => 'Cliente',
            'cliente_telefono' => '1155550000',
            'cliente_provincia' => 'Buenos Aires',
            'subtotal' => $total,
            'total' => $total,
            'estado' => $estado,
            'sucursal' => $sucursal,
        ]);
        $pedido->items()->create([
            'titulo' => $titulo,
            'precio_unitario' => $total / $cantidad,
            'cantidad' => $cantidad,
            'subtotal' => $total,
            'combo_id' => $comboId,
        ]);

        DB::table('pedidos')->where('id', $pedido->id)->update([
            'created_at' => $creado,
            'updated_at' => $creado,
            'despachado_at' => $despachado,
        ]);

        return $pedido->refresh();
    }

    private function metricas(array $query = [])
    {
        return $this->actingAs(User::factory()->create())->get(route('metricas.index', $query));
    }

    public function test_cuenta_los_pedidos_por_estado_segun_su_fecha_de_creacion(): void
    {
        $this->pedido(EstadoPedido::Pendiente, 100, '2026-10-05 15:00:00');
        $this->pedido(EstadoPedido::Pendiente, 100, '2026-10-06 15:00:00');
        $this->pedido(EstadoPedido::Despachado, 100, '2026-10-07 15:00:00', ['despachado_at' => '2026-10-08 15:00:00']);
        $this->pedido(EstadoPedido::Cancelado, 100, '2026-10-09 15:00:00');
        // Otros meses no cuentan.
        $this->pedido(EstadoPedido::Pendiente, 100, '2026-09-30 15:00:00');
        $this->pedido(EstadoPedido::Cancelado, 100, '2026-11-02 15:00:00');

        $this->metricas(['mes' => '2026-10'])
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('Admin/Metricas/Index')
                ->where('mes', '2026-10')
                ->where('metricas.resumen.pedidos.actual', 4)
                ->where('metricas.resumen.pendientes.actual', 2)
                ->where('metricas.resumen.cancelados.actual', 1)
                ->where('metricas.resumen.despachados.actual', 1)
                ->where('metricas.resumen.cancelados.tasa_pct', 25)
                ->where('metricas.resumen.pedidos.anterior', 1)
                // La barra de proporción suma el total del mes y no incluye «otros estados» si no hay.
                ->where('metricas.estados', [
                    ['clave' => 'pendiente', 'label' => 'Pendiente', 'cantidad' => 2, 'principal' => true],
                    ['clave' => 'despachado', 'label' => 'Despachado', 'cantidad' => 1, 'principal' => true],
                    ['clave' => 'cancelado', 'label' => 'Cancelado', 'cantidad' => 1, 'principal' => true],
                ])
            );
    }

    public function test_los_despachados_se_cuentan_por_fecha_de_despacho_y_no_por_la_de_creacion(): void
    {
        // Creado en septiembre, despachado en octubre: es un despachado de octubre.
        $this->pedido(EstadoPedido::Despachado, 100, '2026-09-29 15:00:00', ['despachado_at' => '2026-10-02 15:00:00']);
        // Creado en octubre, despachado en noviembre: no es de octubre.
        $this->pedido(EstadoPedido::Despachado, 100, '2026-10-29 15:00:00', ['despachado_at' => '2026-11-03 15:00:00']);
        // Despachado sin fecha: no entra en ningún mes y se informa aparte.
        $this->pedido(EstadoPedido::Despachado, 100, '2026-10-10 15:00:00');
        // Con fecha de despacho pero que hoy está pendiente: no es un despachado.
        $this->pedido(EstadoPedido::Pendiente, 100, '2026-10-10 15:00:00', ['despachado_at' => '2026-10-11 15:00:00']);

        $this->metricas(['mes' => '2026-10'])
            ->assertInertia(fn ($page) => $page
                ->where('metricas.resumen.despachados.actual', 1)
                ->where('metricas.resumen.despachados.sin_fecha', 1)
            );

        $this->metricas(['mes' => '2026-11'])
            ->assertInertia(fn ($page) => $page
                ->where('metricas.resumen.despachados.actual', 1)
                ->where('metricas.resumen.despachados.anterior', 1)
            );
    }

    public function test_cambio_de_mes_y_comparacion_con_el_mes_anterior(): void
    {
        Carbon::setTestNow('2026-10-20 15:00:00');

        $this->pedido(EstadoPedido::Despachado, 3000, '2026-10-10 15:00:00');
        $this->pedido(EstadoPedido::Despachado, 1000, '2026-09-10 15:00:00');

        $this->metricas(['mes' => '2026-10'])
            ->assertInertia(fn ($page) => $page
                ->where('mesAnterior', '2026-09')
                ->where('mesSiguiente', null) // mes actual: no hay siguiente
                ->where('esMesFuturo', false)
                ->where('metricas.resumen.ventas.actual', 3000)
                ->where('metricas.resumen.ventas.anterior', 1000)
                ->where('metricas.resumen.ventas.variacion_pct', 200)
            );

        $this->metricas(['mes' => '2026-09'])
            ->assertInertia(fn ($page) => $page
                ->where('mesAnterior', '2026-08')
                ->where('mesSiguiente', '2026-10')
                ->where('metricas.resumen.ventas.actual', 1000)
                // Agosto sin ventas: no hay base para un porcentaje.
                ->where('metricas.resumen.ventas.variacion_pct', null)
            );
    }

    public function test_sin_mes_o_con_un_mes_invalido_muestra_el_mes_actual_en_hora_argentina(): void
    {
        // 2026-11-01 01:00 UTC todavía es 31/10 22:00 en Argentina.
        Carbon::setTestNow('2026-11-01 01:00:00');

        $this->metricas()->assertInertia(fn ($page) => $page->where('mes', '2026-10')->where('mesActual', '2026-10'));
        $this->metricas(['mes' => 'basura'])->assertOk()->assertInertia(fn ($page) => $page->where('mes', '2026-10'));
        $this->metricas(['mes' => '2026-13'])->assertOk()->assertInertia(fn ($page) => $page->where('mes', '2026-10'));
    }

    public function test_limites_del_mes_con_la_base_en_utc(): void
    {
        // Octubre argentino = de 2026-10-01 03:00:00 UTC a 2026-11-01 02:59:59 UTC.
        $this->pedido(EstadoPedido::Despachado, 1, '2026-10-01 02:59:59', ['despachado_at' => '2026-10-01 02:59:59']); // 30/09 23:59:59 ART
        $this->pedido(EstadoPedido::Despachado, 10, '2026-10-01 03:00:00', ['despachado_at' => '2026-10-01 03:00:00']); // 01/10 00:00:00 ART
        $this->pedido(EstadoPedido::Despachado, 100, '2026-11-01 02:30:00', ['despachado_at' => '2026-11-01 02:30:00']); // 31/10 23:30 ART
        $this->pedido(EstadoPedido::Despachado, 1000, '2026-11-01 03:30:00', ['despachado_at' => '2026-11-01 03:30:00']); // 01/11 00:30 ART

        $this->metricas(['mes' => '2026-10'])
            ->assertInertia(fn ($page) => $page
                ->where('metricas.resumen.pedidos.actual', 2)
                ->where('metricas.resumen.despachados.actual', 2)
                ->where('metricas.resumen.ventas.actual', 110)
                ->has('metricas.serie', 31)
                // El pedido de las 23:30 del 31/10 ART se anota el día 31 y no el 1/11 de UTC.
                ->where('metricas.serie.0', ['fecha' => '2026-10-01', 'pedidos' => 1, 'ventas' => 10])
                ->where('metricas.serie.30', ['fecha' => '2026-10-31', 'pedidos' => 1, 'ventas' => 100])
            );

        $this->metricas(['mes' => '2026-11'])
            ->assertInertia(fn ($page) => $page
                ->where('metricas.resumen.pedidos.actual', 1) // solo el de 00:30 del 1/11 ART
                ->where('metricas.serie.0.pedidos', 1)
                ->where('metricas.serie.0.ventas', 1000)
            );
    }

    public function test_limites_del_mes_con_la_base_en_hora_argentina(): void
    {
        // Misma consulta pero con APP_TIMEZONE = Buenos Aires: lo guardado YA es hora argentina y el desfase es 0.
        config(['app.timezone' => 'America/Argentina/Buenos_Aires']);

        $this->assertSame(0, ZonaHoraria::desfaseSegundos(Carbon::parse('2026-10-01 12:00:00', 'UTC')));

        $this->pedido(EstadoPedido::Despachado, 1, '2026-09-30 23:59:59', ['despachado_at' => '2026-09-30 23:59:59']);
        $this->pedido(EstadoPedido::Despachado, 10, '2026-10-01 00:00:00', ['despachado_at' => '2026-10-01 00:00:00']);
        $this->pedido(EstadoPedido::Despachado, 100, '2026-10-31 23:30:00', ['despachado_at' => '2026-10-31 23:30:00']);
        $this->pedido(EstadoPedido::Despachado, 1000, '2026-11-01 00:30:00', ['despachado_at' => '2026-11-01 00:30:00']);

        $this->metricas(['mes' => '2026-10'])
            ->assertInertia(fn ($page) => $page
                ->where('metricas.resumen.pedidos.actual', 2)
                ->where('metricas.resumen.despachados.actual', 2)
                ->where('metricas.resumen.ventas.actual', 110)
                ->where('metricas.serie.0', ['fecha' => '2026-10-01', 'pedidos' => 1, 'ventas' => 10])
                ->where('metricas.serie.30', ['fecha' => '2026-10-31', 'pedidos' => 1, 'ventas' => 100])
            );

        $this->metricas(['mes' => '2026-11'])
            ->assertInertia(fn ($page) => $page
                ->where('metricas.resumen.pedidos.actual', 1)
                ->where('metricas.serie.0', ['fecha' => '2026-11-01', 'pedidos' => 1, 'ventas' => 1000])
            );
    }

    public function test_el_desfase_horario_se_deriva_de_la_config(): void
    {
        $referencia = Carbon::parse('2026-10-01 12:00:00', 'UTC');

        $this->assertSame(-10800, ZonaHoraria::desfaseSegundos($referencia)); // base UTC (la de los tests)

        config(['app.timezone' => 'America/Argentina/Buenos_Aires']);
        $this->assertSame(0, ZonaHoraria::desfaseSegundos($referencia));

        $this->assertStringContainsString("'0 seconds'", ZonaHoraria::sqlDiaLocal('created_at', $referencia));
    }

    public function test_mes_vacio_y_mes_futuro_se_ven_como_estado_vacio_sin_errores(): void
    {
        Carbon::setTestNow('2026-10-20 15:00:00');

        $this->metricas(['mes' => '2026-03'])
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->where('metricas.vacio', true)
                ->where('esMesFuturo', false)
                ->where('metricas.resumen.ventas.actual', 0)
                ->where('metricas.resumen.ticket_promedio.actual', 0)
                ->where('metricas.resumen.cancelados.tasa_pct', null)
                ->where('metricas.estados', [])
                ->where('metricas.serie', [])
                ->where('metricas.top_productos', [])
            );

        $this->metricas(['mes' => '2027-05'])
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->where('esMesFuturo', true)
                ->where('mesSiguiente', null)
                ->where('metricas.vacio', true)
            );
    }

    public function test_las_ventas_usan_pedidos_total_sin_cancelados_y_el_recargo_va_aparte(): void
    {
        $this->pedido(EstadoPedido::Despachado, 1000, '2026-10-10 15:00:00');
        // Con tarjeta en cuotas: total_con_recargo (1100) NO es lo que suma; el recargo (100) se informa aparte.
        $this->pedido(EstadoPedido::Despachado, 3000, '2026-10-11 15:00:00', [
            'plan_pago_nombre' => 'Visa', 'plan_pago_cuotas' => 3, 'recargo_porcentaje' => 10, 'recargo_monto' => 300, 'total_con_recargo' => 3300,
        ]);
        $this->pedido(EstadoPedido::Pendiente, 500, '2026-10-12 15:00:00');
        $this->pedido(EstadoPedido::Cancelado, 9999, '2026-10-14 15:00:00', [
            'plan_pago_nombre' => 'Visa', 'plan_pago_cuotas' => 3, 'recargo_monto' => 999, 'total_con_recargo' => 10998,
        ]);

        $this->metricas(['mes' => '2026-10'])
            ->assertInertia(fn ($page) => $page
                ->where('metricas.resumen.ventas.actual', 4000)
                ->where('metricas.resumen.ventas.cantidad', 2)
                ->where('metricas.resumen.ventas.recargo', 300)
                ->where('metricas.resumen.ventas.ventas_con_tarjeta', 1)
                ->where('metricas.resumen.ticket_promedio.actual', 2000)
                ->has('metricas.por_pago', 2)
                ->where('metricas.por_pago.0.nombre', 'Visa · 3 cuotas')
                ->where('metricas.por_pago.0.monto', 3000)
                ->where('metricas.por_pago.1.nombre', 'Sin plan de tarjeta')
                ->where('metricas.por_pago.1.monto', 1000)
            );
    }

    public function test_top_de_productos_y_combos_excluyen_cancelados_y_pendientes(): void
    {
        $combo = Combo::create(['titulo' => 'Combo Fiesta', 'precio' => 5000]);

        $this->pedido(EstadoPedido::Despachado, 2000, '2026-10-10 15:00:00', [], 'Pistola', 2);
        $this->pedido(EstadoPedido::Despachado, 500, '2026-10-11 15:00:00', [], 'Chispa', 1);
        $this->pedido(EstadoPedido::Despachado, 5000, '2026-10-12 15:00:00', [], 'Combo Fiesta', 1, $combo->id);
        $this->pedido(EstadoPedido::Cancelado, 90000, '2026-10-13 15:00:00', [], 'Cancelado', 9);
        $this->pedido(EstadoPedido::Pendiente, 80000, '2026-10-13 15:00:00', [], 'Pendiente', 8);
        $this->pedido(EstadoPedido::Cancelado, 70000, '2026-10-13 15:00:00', [], 'Combo cancelado', 7, $combo->id);

        $this->metricas(['mes' => '2026-10'])
            ->assertInertia(fn ($page) => $page
                ->where('metricas.top_productos', [
                    ['nombre' => 'Pistola', 'unidades' => 2, 'monto' => 2000],
                    ['nombre' => 'Chispa', 'unidades' => 1, 'monto' => 500],
                ])
                ->where('metricas.top_combos', [
                    ['nombre' => 'Combo Fiesta', 'unidades' => 1, 'monto' => 5000],
                ])
            );
    }

    public function test_ventas_por_sucursal_y_medio_de_pago(): void
    {
        $this->pedido(EstadoPedido::Despachado, 1000, '2026-10-10 15:00:00', [], 'P', 1, null, Sucursal::BuenosAires);
        $this->pedido(EstadoPedido::Despachado, 4000, '2026-10-11 15:00:00', [
            'plan_pago_nombre' => 'Visa', 'plan_pago_cuotas' => 6, 'recargo_monto' => 400, 'total_con_recargo' => 4400,
        ], 'P', 1, null, Sucursal::Cordoba);
        $this->pedido(EstadoPedido::Cancelado, 7000, '2026-10-11 15:00:00', [], 'P', 1, null, Sucursal::Cordoba);

        $this->metricas(['mes' => '2026-10'])
            ->assertInertia(fn ($page) => $page
                ->has('metricas.por_sucursal', 2)
                ->where('metricas.por_sucursal.0.monto', 4000)
                ->where('metricas.por_sucursal.0.cantidad', 1)
                ->where('metricas.por_sucursal.1.monto', 1000)
                ->where('metricas.por_pago.0.nombre', 'Visa · 6 cuotas')
                ->where('metricas.por_pago.0.recargo', 400)
                ->where('metricas.por_pago.1.nombre', 'Sin plan de tarjeta')
            );
    }

    public function test_pedidos_del_central_en_otros_estados_aparecen_como_otros_y_no_se_asimilan_a_despachado(): void
    {
        $this->pedido(EstadoPedido::Despachado, 100, '2026-10-10 15:00:00', ['despachado_at' => '2026-10-11 15:00:00']);
        $this->pedido(EstadoPedido::Entregado, 100, '2026-10-10 15:00:00', ['rukoz_ref' => 'CHP-1', 'confirmado_at' => '2026-10-10 16:00:00', 'despachado_at' => '2026-10-11 15:00:00']);
        $this->pedido(EstadoPedido::Anulado, 100, '2026-10-10 15:00:00', ['rukoz_ref' => 'CHP-2', 'confirmado_at' => '2026-10-10 16:00:00']);

        $this->metricas(['mes' => '2026-10'])
            ->assertInertia(fn ($page) => $page
                // «Entregado» tiene despachado_at pero no cuenta como despachado: esa equivalencia no está decidida.
                ->where('metricas.resumen.despachados.actual', 1)
                ->where('metricas.resumen.pedidos.actual', 3)
                ->where('metricas.estados.0.clave', 'despachado')
                ->where('metricas.estados.1.clave', 'entregado')
                ->where('metricas.estados.1.principal', false)
                ->where('metricas.estados.2.clave', 'anulado')
            );
    }

    public function test_los_pendientes_globales_no_dependen_del_mes_mirado(): void
    {
        Carbon::setTestNow('2026-10-20 15:00:00');

        $this->pedido(EstadoPedido::Pendiente, 100, '2026-08-10 15:00:00'); // hace 71 días
        $this->pedido(EstadoPedido::Pendiente, 100, '2026-10-15 15:00:00');
        $this->pedido(EstadoPedido::Cancelado, 100, '2026-07-01 15:00:00');

        foreach (['2026-10', '2026-03'] as $mes) {
            $this->metricas(['mes' => $mes])
                ->assertInertia(fn ($page) => $page
                    ->where('metricas.pendientes_global.cantidad', 2)
                    ->where('metricas.pendientes_global.mas_viejo_dias', 71)
                    ->where('metricas.pendientes_global.mas_viejo_desde', '2026-08-10')
                );
        }
    }

    public function test_sin_pendientes_el_aviso_global_viene_vacio(): void
    {
        $this->metricas(['mes' => '2026-10'])
            ->assertInertia(fn ($page) => $page
                ->where('metricas.pendientes_global.cantidad', 0)
                ->where('metricas.pendientes_global.mas_viejo_dias', null)
            );
    }

    public function test_indicador_de_hoy_usa_el_dia_argentino(): void
    {
        // 2026-10-20 02:00 UTC = 19/10 23:00 ART: «hoy» es el 19.
        Carbon::setTestNow('2026-10-20 02:00:00');

        $this->pedido(EstadoPedido::Despachado, 700, '2026-10-19 12:00:00');      // 19/10 09:00 ART
        $this->pedido(EstadoPedido::Pendiente, 50, '2026-10-19 03:30:00');        // 19/10 00:30 ART
        $this->pedido(EstadoPedido::Despachado, 999, '2026-10-19 02:30:00');      // 18/10 23:30 ART: ayer

        $this->metricas(['mes' => '2026-09'])
            ->assertInertia(fn ($page) => $page
                ->where('metricas.hoy.fecha', '2026-10-19')
                ->where('metricas.hoy.pedidos', 2)
                ->where('metricas.hoy.ventas', 700)
            );
    }

    public function test_el_listado_de_pedidos_filtra_por_mes_y_fecha_de_las_tarjetas(): void
    {
        $this->pedido(EstadoPedido::Despachado, 100, '2026-09-29 15:00:00', ['despachado_at' => '2026-10-02 15:00:00'], 'Despachado en octubre');
        $this->pedido(EstadoPedido::Despachado, 100, '2026-10-05 15:00:00', ['despachado_at' => '2026-11-03 15:00:00'], 'Despachado en noviembre');
        $this->pedido(EstadoPedido::Despachado, 100, '2026-11-01 02:30:00', ['despachado_at' => '2026-11-01 02:30:00'], 'Despachado 31/10 23:30 ART');
        $this->pedido(EstadoPedido::Pendiente, 100, '2026-10-06 15:00:00', [], 'Pendiente de octubre');
        $this->pedido(EstadoPedido::Pendiente, 100, '2026-11-01 03:30:00', [], 'Pendiente 01/11 00:30 ART');

        $admin = User::factory()->create();

        $this->actingAs($admin)->get(route('pedidos.index', ['estado' => 'despachado', 'mes' => '2026-10', 'fecha' => 'despacho']))
            ->assertInertia(fn ($page) => $page
                ->where('filtroMes', '2026-10')
                ->where('filtroFecha', 'despacho')
                ->has('pedidos.data', 2)
                ->where('pedidos.data.0.items.0.titulo', fn ($t) => in_array($t, ['Despachado en octubre', 'Despachado 31/10 23:30 ART'], true))
                // Las tarjetas del listado siguen siendo globales.
                ->where('stats.despachados_count', 3)
            );

        $this->actingAs($admin)->get(route('pedidos.index', ['estado' => 'pendiente', 'mes' => '2026-10', 'fecha' => 'creacion']))
            ->assertInertia(fn ($page) => $page
                ->has('pedidos.data', 1)
                ->where('pedidos.data.0.items.0.titulo', 'Pendiente de octubre')
            );

        // Sin mes, el listado es el de siempre.
        $this->actingAs($admin)->get(route('pedidos.index', ['estado' => 'pendiente']))
            ->assertInertia(fn ($page) => $page->where('filtroMes', null)->has('pedidos.data', 2));
    }

    public function test_el_listado_rechaza_un_mes_mal_formado(): void
    {
        $this->actingAs(User::factory()->create())
            ->get(route('pedidos.index', ['mes' => '2026-99']))
            ->assertSessionHasErrors('mes');
    }

    public function test_la_migracion_de_indices_es_idempotente(): void
    {
        $this->assertTrue(Schema::hasIndex('pedidos', ['created_at']));
        $this->assertTrue(Schema::hasIndex('pedidos', ['despachado_at']));

        $migracion = require database_path('migrations/2026_12_20_120000_add_indices_de_fecha_to_pedidos_table.php');
        $migracion->up(); // volver a correrla no falla ni duplica índices

        $this->assertTrue(Schema::hasIndex('pedidos', ['created_at']));
    }
}
