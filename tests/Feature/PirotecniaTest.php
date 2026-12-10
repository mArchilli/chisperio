<?php

namespace Tests\Feature;

use App\Models\Categoria;
use App\Models\Combo;
use App\Models\Producto;
use App\Models\Subcategoria;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PirotecniaTest extends TestCase
{
    use RefreshDatabase;

    private function producto(Categoria $categoria, array $datos = []): Producto
    {
        $producto = Producto::factory()->create(['is_active' => true, 'stock' => null, ...$datos]);
        $producto->categorias()->attach($categoria);

        return $producto;
    }

    private function props(string $query = ''): array
    {
        return $this->get('/pirotecnia'.$query)->assertOk()->viewData('page')['props'];
    }

    public function test_muestra_solo_pirotecnia_publicada_incluso_sin_stock_y_conserva_el_catalogo_general(): void
    {
        $equipamiento = Categoria::create(['nombre' => 'Equipamiento']);
        $fuegos = Categoria::create(['nombre' => 'Fuegos Artificiales']);
        $torta = $this->producto($fuegos, ['titulo' => 'Torta Alfa', 'stock' => 0]);
        $this->producto($fuegos, ['is_active' => false]);
        $this->producto($equipamiento, ['titulo' => 'Base giratoria', 'is_featured' => true]);
        Combo::create(['titulo' => 'Combo de prueba', 'precio' => 500, 'is_active' => true]);

        $props = $this->props();
        $this->assertSame('pirotecnia', $props['seccion']);
        $this->assertSame([$torta->id], array_column($props['productos']['data'], 'id'));
        $this->assertSame([$fuegos->id], array_column($props['categorias'], 'id'));
        $this->assertSame([], $props['combos']);
        $this->assertFalse($props['disponibles']['destacados']);
        $catalogo = $this->get('/tienda')->assertOk()->viewData('page')['props'];
        $this->assertSame(2, $catalogo['productos']['total']);
        $this->assertNull($catalogo['seccion']);
    }

    public function test_busqueda_subcategoria_y_orden_se_aplican_dentro_de_la_seccion(): void
    {
        $fuegos = Categoria::create(['nombre' => 'Fuegos Artificiales']);
        $sub = Subcategoria::create(['nombre' => '25 Tiros', 'categoria_id' => $fuegos->id]);
        $barata = $this->producto($fuegos, ['titulo' => 'Torta A', 'precio' => 100]);
        $cara = $this->producto($fuegos, ['titulo' => 'Torta B', 'precio' => 200]);
        $barata->subcategorias()->attach($sub);
        $cara->subcategorias()->attach($sub);
        $this->producto($fuegos, ['titulo' => 'Torta sin subcategoría', 'precio' => 300]);
        $otra = Categoria::create(['nombre' => 'Cotillon']);
        $this->producto($otra, ['titulo' => 'Torta ajena', 'precio' => 400]);

        $props = $this->props('?q=Torta&subcategoria='.$sub->id.'&orden=precio-desc');
        $this->assertSame([$cara->id, $barata->id], array_column($props['productos']['data'], 'id'));
        $this->assertSame('precio-desc', $props['filters']['orden']);
        $this->assertSame(0, $this->props('?categoria='.$otra->id)['productos']['total']);
        $this->assertSame(3, $this->props('?filter=combos')['productos']['total']);
        $this->assertSame([], $this->props('?filter=combos')['combos']);
    }

    public function test_paginar_y_restaurar_tandas_no_sale_de_pirotecnia(): void
    {
        $fuegos = Categoria::create(['nombre' => 'Fuegos Artificiales']);
        for ($i = 0; $i < 25; $i++) {
            $this->producto($fuegos, ['titulo' => sprintf('Torta %02d', $i)]);
        }
        $this->producto(Categoria::create(['nombre' => 'Chispas frias']));
        $primera = $this->props('?orden=precio-asc');
        $segunda = $this->props('?orden=precio-asc&page=2');
        $this->assertSame(25, $primera['productos']['total']);
        $this->assertCount(24, $primera['productos']['data']);
        $this->assertCount(1, $segunda['productos']['data']);
        $this->assertStringContainsString('/pirotecnia?', $primera['productos']['next_page_url']);
        $this->assertStringContainsString('orden=precio-asc', $primera['productos']['next_page_url']);
        $this->assertCount(25, $this->props('?paginas=2')['productos']['data']);
    }

    public function test_sin_categoria_de_pirotecnia_muestra_vacio_y_no_el_catalogo_completo(): void
    {
        $this->producto(Categoria::create(['nombre' => 'Equipamiento']));
        $props = $this->props();
        $this->assertSame(0, $props['productos']['total']);
        $this->assertSame([], $props['categorias']);
    }

    public function test_portada_recibe_pirotecnia_activa_con_stock_ordenada_por_precio(): void
    {
        $fuegos = Categoria::create(['nombre' => 'Fuegos Artificiales']);
        $cara = $this->producto($fuegos, ['precio' => 500]);
        $barata = $this->producto($fuegos, ['precio' => 100, 'is_featured' => false]);
        $this->producto($fuegos, ['is_active' => false]);
        $this->producto($fuegos, ['stock' => 0]);
        $this->producto(Categoria::create(['nombre' => 'Cotillon']));

        $props = $this->get('/')->assertOk()->viewData('page')['props'];
        $this->assertSame([$barata->id, $cara->id], array_column($props['productosPirotecnia'], 'id'));
        $this->assertArrayHasKey('imagen_principal', $props['productosPirotecnia'][0]);
        $this->assertArrayHasKey('escalas_precio', $props['productosPirotecnia'][0]);
        $this->assertFalse($props['productosPirotecnia'][0]['tiene_variantes']);
    }
}
