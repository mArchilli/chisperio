<?php

namespace Tests\Feature;

use App\Enums\EstadoPedido;
use App\Enums\Sucursal;
use App\Models\Pedido;
use App\Models\User;
use App\Support\ZonaHoraria;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * Dashboard y listado de pedidos: ventas (despachados) separadas de pendientes, cancelados fuera, y los
 * días/meses interpretados en hora argentina sobre fechas guardadas en UTC. Las métricas mensuales del admin
 * (/admin/metricas) se prueban en MetricasMensualesTest.
 */
class MetricasTest extends TestCase
{
    use RefreshDatabase;

    protected function tearDown(): void
    {
        Carbon::setTestNow();

        parent::tearDown();
    }

    /** Crea un pedido con un ítem y le fija created_at (en UTC, como se guarda). */
    private function pedido(EstadoPedido $estado, float $total, string $creadoUtc, string $titulo = 'Producto', Sucursal $sucursal = Sucursal::BuenosAires): Pedido
    {
        $pedido = Pedido::create([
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
            'precio_unitario' => $total,
            'cantidad' => 1,
            'subtotal' => $total,
        ]);

        DB::table('pedidos')->where('id', $pedido->id)->update(['created_at' => $creadoUtc, 'updated_at' => $creadoUtc]);

        return $pedido;
    }

    public function test_dashboard_agrupa_pedidos_por_dia_argentino(): void
    {
        Carbon::setTestNow('2026-10-20 15:00:00'); // 12:00 ART

        $this->pedido(EstadoPedido::Pendiente, 1, '2026-10-19 02:30:00'); // 18/10 23:30 ART
        $this->pedido(EstadoPedido::Pendiente, 1, '2026-10-19 03:30:00'); // 19/10 00:30 ART

        $this->actingAs(User::factory()->create())->get(route('dashboard'))
            ->assertInertia(fn ($page) => $page
                ->has('stats.pedidos_por_dia', 30)
                ->where('stats.pedidos_por_dia.29.fecha', '2026-10-20')
                ->where('stats.pedidos_por_dia.29.cantidad', 0)
                ->where('stats.pedidos_por_dia.28.fecha', '2026-10-19')
                ->where('stats.pedidos_por_dia.28.cantidad', 1)
                ->where('stats.pedidos_por_dia.27.fecha', '2026-10-18')
                ->where('stats.pedidos_por_dia.27.cantidad', 1)
            );
    }

    public function test_dashboard_cuenta_los_despachados_del_mes_argentino(): void
    {
        $pedido = $this->pedido(EstadoPedido::Despachado, 1, '2026-10-02 12:00:00');
        // Despachado el 31/10 a las 23:00 ART (= 01/11 02:00 UTC): sigue siendo octubre.
        DB::table('pedidos')->where('id', $pedido->id)->update(['despachado_at' => '2026-11-01 02:00:00']);

        Carbon::setTestNow('2026-10-31 23:30:00'); // 20:30 ART del 31/10
        $this->actingAs(User::factory()->create())->get(route('dashboard'))
            ->assertInertia(fn ($page) => $page->where('stats.pedidos_despachados_mes', 1));

        Carbon::setTestNow('2026-11-01 03:30:00'); // 00:30 ART del 1/11: ya es noviembre
        $this->actingAs(User::factory()->create())->get(route('dashboard'))
            ->assertInertia(fn ($page) => $page->where('stats.pedidos_despachados_mes', 0));
    }

    public function test_dashboard_producto_mas_vendido_solo_considera_ventas(): void
    {
        $this->pedido(EstadoPedido::Despachado, 100, '2026-10-10 12:00:00', 'Vendido');
        $this->pedido(EstadoPedido::Pendiente, 100, '2026-10-10 12:00:00', 'Reservado');
        $this->pedido(EstadoPedido::Pendiente, 100, '2026-10-10 12:00:00', 'Reservado');

        $this->actingAs(User::factory()->create())->get(route('dashboard'))
            ->assertInertia(fn ($page) => $page->where('stats.producto_mas_vendido.nombre', 'Vendido'));
    }

    public function test_listado_de_pedidos_separa_ventas_de_pendientes(): void
    {
        $this->pedido(EstadoPedido::Despachado, 1000, '2026-10-10 12:00:00');
        $this->pedido(EstadoPedido::Pendiente, 300, '2026-10-10 12:00:00');
        $this->pedido(EstadoPedido::Cancelado, 7000, '2026-10-10 12:00:00');

        $this->actingAs(User::factory()->create())->get(route('pedidos.index'))
            ->assertInertia(fn ($page) => $page
                ->where('stats.facturacion', 1000)
                ->where('stats.pendientes_monto', 300)
                ->where('stats.unidades_vendidas', 1)
            );
    }

    public function test_zona_horaria_convierte_dias_argentinos_a_la_zona_de_la_base(): void
    {
        [$inicio, $fin] = ZonaHoraria::rangoDelDia('2026-10-18');

        $this->assertSame('2026-10-18 03:00:00', $inicio->format('Y-m-d H:i:s'));
        $this->assertSame('2026-10-19 02:59:59', $fin->format('Y-m-d H:i:s'));
        $this->assertSame('UTC', $inicio->getTimezone()->getName());

        $local = ZonaHoraria::aLocal(Carbon::parse('2026-10-19 02:59:59', 'UTC'));
        $this->assertSame('2026-10-18 23:59:59', $local->format('Y-m-d H:i:s'));
    }
}
