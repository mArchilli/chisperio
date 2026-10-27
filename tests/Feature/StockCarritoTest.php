<?php

namespace Tests\Feature;

use App\Models\Combo;
use App\Models\ComboProducto;
use App\Models\Producto;
use App\Models\ProductoVariante;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/**
 * CHK-1e — POST /api/carrito/stock: el disponible actual de cada línea del carrito, leído del espejo local de stock (columnas de la
 * web), sin llamar al Central. Es lo que usan el carrito, el drawer y el checkout para ajustar cantidades antes de enviar el pedido.
 */
class StockCarritoTest extends TestCase
{
    use RefreshDatabase;

    private function consultar(array $items = [], array $combos = [], string $ip = '203.0.113.50')
    {
        return $this->withServerVariables(['REMOTE_ADDR' => $ip])->postJson('/api/carrito/stock', ['items' => $items, 'combos' => $combos]);
    }

    private function variante(Producto $producto, ?int $stock, bool $activa = true): ProductoVariante
    {
        return ProductoVariante::create([
            'producto_id' => $producto->id, 'nombre' => 'Color '.($producto->variantes()->count() + 1), 'color_hex' => '#123456',
            'precio_adicional' => 0, 'stock' => $stock, 'is_active' => $activa,
        ]);
    }

    public function test_devuelve_el_stock_actual_de_cada_linea_bajo_su_clave(): void
    {
        $limitado = Producto::factory()->create(['stock' => 7]);
        $agotado = Producto::factory()->create(['stock' => 0]);

        $this->consultar([
            ['key' => 'a', 'producto_id' => $limitado->id],
            ['key' => 'b', 'producto_id' => $agotado->id],
        ])->assertOk()->assertExactJson(['lineas' => [
            ['key' => 'a', 'disponible' => 7],
            ['key' => 'b', 'disponible' => 0],
        ]]);
    }

    public function test_las_claves_numericas_de_un_carrito_real_vuelven_intactas_y_en_orden(): void
    {
        // La clave de una línea de producto simple es su id ('12'): no puede perderse ni renumerarse al juntar productos y combos.
        $uno = Producto::factory()->create(['stock' => 4]);
        $dos = Producto::factory()->create(['stock' => 0]);
        $combo = Combo::create(['titulo' => 'Combo', 'precio' => 3000, 'is_active' => false]);

        $this->consultar(
            [['key' => (string) $dos->id, 'producto_id' => $dos->id], ['key' => (string) $uno->id, 'producto_id' => $uno->id]],
            [['key' => "combo:{$combo->id}::", 'combo_id' => $combo->id]],
        )->assertOk()->assertExactJson(['lineas' => [
            ['key' => (string) $dos->id, 'disponible' => 0],
            ['key' => (string) $uno->id, 'disponible' => 4],
            ['key' => "combo:{$combo->id}::", 'disponible' => 0],
        ]]);
    }

    public function test_un_producto_a_pedido_o_ilimitado_no_tiene_tope(): void
    {
        $aPedido = Producto::factory()->create(['stock' => null]);

        $this->consultar([['key' => 'a', 'producto_id' => $aPedido->id]])
            ->assertOk()
            ->assertExactJson(['lineas' => [['key' => 'a', 'disponible' => null]]]);
    }

    public function test_con_variante_manda_el_stock_de_la_variante_y_no_el_del_producto(): void
    {
        $producto = Producto::factory()->create(['stock' => 99]);
        $roja = $this->variante($producto, 4);
        $ilimitada = $this->variante($producto, null);
        $inactiva = $this->variante($producto, 10, activa: false);

        $this->consultar([
            ['key' => 'roja', 'producto_id' => $producto->id, 'variante_id' => $roja->id],
            ['key' => 'ilimitada', 'producto_id' => $producto->id, 'variante_id' => $ilimitada->id],
            ['key' => 'inactiva', 'producto_id' => $producto->id, 'variante_id' => $inactiva->id],
            ['key' => 'inexistente', 'producto_id' => $producto->id, 'variante_id' => 999999],
        ])->assertOk()->assertExactJson(['lineas' => [
            ['key' => 'roja', 'disponible' => 4],
            ['key' => 'ilimitada', 'disponible' => null],
            ['key' => 'inactiva', 'disponible' => 0],
            ['key' => 'inexistente', 'disponible' => 0],
        ]]);
    }

    public function test_un_producto_inactivo_o_borrado_figura_agotado(): void
    {
        $inactivo = Producto::factory()->create(['stock' => 10, 'is_active' => false]);

        $this->consultar([
            ['key' => 'inactivo', 'producto_id' => $inactivo->id],
            ['key' => 'borrado', 'producto_id' => 999999],
        ])->assertOk()->assertExactJson(['lineas' => [
            ['key' => 'inactivo', 'disponible' => 0],
            ['key' => 'borrado', 'disponible' => 0],
        ]]);
    }

    public function test_un_producto_con_variantes_sin_variante_elegida_no_se_informa(): void
    {
        $producto = Producto::factory()->create(['stock' => 5]);
        $this->variante($producto, 3);

        $this->consultar([['key' => 'a', 'producto_id' => $producto->id]])
            ->assertOk()
            ->assertExactJson(['lineas' => []]);
    }

    public function test_un_combo_se_deriva_de_sus_componentes_y_la_variante_elegida(): void
    {
        $fijo = Producto::factory()->create(['stock' => 20]);
        $aElegir = Producto::factory()->create(['stock' => 20]);
        $roja = $this->variante($aElegir, 3);
        $azul = $this->variante($aElegir, 10);

        $combo = Combo::create(['titulo' => 'Combo', 'precio' => 3000, 'is_active' => true]);
        ComboProducto::create(['combo_id' => $combo->id, 'producto_id' => $fijo->id, 'cantidad' => 2, 'orden' => 0]); // 20 / 2 = 10 combos
        $item = ComboProducto::create(['combo_id' => $combo->id, 'producto_id' => $aElegir->id, 'cantidad' => 1, 'orden' => 1]);

        $this->consultar([], [
            ['key' => 'con-roja', 'combo_id' => $combo->id, 'selecciones' => [['combo_producto_id' => $item->id, 'variante_id' => $roja->id]]],
            ['key' => 'con-azul', 'combo_id' => $combo->id, 'selecciones' => [['combo_producto_id' => $item->id, 'variante_id' => $azul->id]]],
        ])->assertOk()->assertExactJson(['lineas' => [
            ['key' => 'con-roja', 'disponible' => 3],
            ['key' => 'con-azul', 'disponible' => 10],
        ]]);
    }

    public function test_un_combo_inactivo_o_borrado_figura_agotado(): void
    {
        $combo = Combo::create(['titulo' => 'Combo', 'precio' => 3000, 'is_active' => false]);

        $this->consultar([], [
            ['key' => 'inactivo', 'combo_id' => $combo->id],
            ['key' => 'borrado', 'combo_id' => 999999],
        ])->assertOk()->assertExactJson(['lineas' => [
            ['key' => 'inactivo', 'disponible' => 0],
            ['key' => 'borrado', 'disponible' => 0],
        ]]);
    }

    public function test_no_llama_al_central(): void
    {
        Http::fake();
        $producto = Producto::factory()->create(['stock' => 3]);

        $this->consultar([['key' => 'a', 'producto_id' => $producto->id]])->assertOk();

        Http::assertNothingSent();
    }

    public function test_un_carrito_vacio_responde_sin_lineas(): void
    {
        $this->consultar()->assertOk()->assertExactJson(['lineas' => []]);
    }

    public function test_rechaza_un_pedido_mal_formado(): void
    {
        $this->postJson('/api/carrito/stock', ['items' => [['producto_id' => 1]]])->assertStatus(422)->assertJsonValidationErrors('items.0.key');
        $this->postJson('/api/carrito/stock', ['items' => 'x'])->assertStatus(422);
    }

    public function test_tiene_throttle_por_ip(): void
    {
        config(['limites.stock_carrito_por_minuto' => 2]);
        $producto = Producto::factory()->create(['stock' => 3]);
        $item = [['key' => 'a', 'producto_id' => $producto->id]];

        $this->consultar($item, [], '203.0.113.60')->assertOk();
        $this->consultar($item, [], '203.0.113.60')->assertOk();
        $this->consultar($item, [], '203.0.113.60')
            ->assertStatus(429)
            ->assertJson(['message' => 'Esperá un momento y probá de nuevo.']);

        // Otra IP no comparte el límite.
        $this->consultar($item, [], '203.0.113.61')->assertOk();
    }
}
