<?php

namespace Tests\Feature;

use App\Models\Categoria;
use App\Models\Combo;
use App\Models\Producto;
use App\Models\ProductoVariante;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * `tiene_video` (bool) en las cards del listado: tienda, pirotecnia, combos y home.
 * Regla: archivo de video con `ruta` real (no nula, no vacía, no solo espacios), general o
 * de un color activo.
 */
class TiendaTieneVideoTest extends TestCase
{
    use RefreshDatabase;

    private function producto(string $titulo = 'Bengala', array $extra = []): Producto
    {
        return Producto::factory()->create(['titulo' => $titulo, 'is_active' => true, 'stock' => 10, ...$extra]);
    }

    private function agregarVideo(Producto $producto, string $ruta, ?int $varianteId = null): void
    {
        $producto->media()->create(['tipo' => 'video', 'ruta' => $ruta, 'orden' => 0, 'producto_variante_id' => $varianteId]);
    }

    private function variante(Producto $producto, bool $activa): ProductoVariante
    {
        return ProductoVariante::create([
            'producto_id' => $producto->id, 'nombre' => $activa ? 'Rojo' : 'Oculto', 'color_hex' => '#ff0000',
            'precio_adicional' => 0, 'stock' => 5, 'is_active' => $activa, 'orden' => 1,
        ]);
    }

    private function tiendaPorTitulo(string $url = '/tienda'): array
    {
        $data = $this->get($url)->assertOk()->viewData('page')['props']['productos']['data'];

        return collect($data)->keyBy('titulo')->all();
    }

    public function test_producto_con_video_manda_true(): void
    {
        $this->agregarVideo($this->producto('Con video'), 'productos/videos/a.mp4');

        $this->assertSame(true, $this->tiendaPorTitulo()['Con video']['tiene_video']);
    }

    public function test_producto_sin_video_manda_false(): void
    {
        $this->producto('Sin nada');
        $soloImagen = $this->producto('Solo imagen');
        $soloImagen->media()->create(['tipo' => 'imagen', 'ruta' => 'img/a.jpg', 'orden' => 0, 'is_principal' => true]);

        $lista = $this->tiendaPorTitulo();

        $this->assertSame(false, $lista['Sin nada']['tiene_video']);
        $this->assertSame(false, $lista['Solo imagen']['tiene_video']);
    }

    public function test_video_con_ruta_vacia_o_solo_espacios_no_cuenta(): void
    {
        $this->agregarVideo($this->producto('Ruta vacia'), '');
        $this->agregarVideo($this->producto('Ruta espacios'), '   ');
        // `ruta` es NOT NULL en la base, así que el caso NULL no se puede insertar; la regla
        // igual lo excluye (whereNotNull) por si la columna se vuelve nullable.

        $lista = $this->tiendaPorTitulo();

        $this->assertSame(false, $lista['Ruta vacia']['tiene_video']);
        $this->assertSame(false, $lista['Ruta espacios']['tiene_video']);
    }

    public function test_video_de_un_color_activo_cuenta_y_el_de_un_color_inactivo_no(): void
    {
        $conActiva = $this->producto('Color activo');
        $this->agregarVideo($conActiva, 'v/activo.mp4', $this->variante($conActiva, true)->id);

        $conInactiva = $this->producto('Color inactivo');
        $this->agregarVideo($conInactiva, 'v/inactivo.mp4', $this->variante($conInactiva, false)->id);

        $lista = $this->tiendaPorTitulo();

        $this->assertSame(true, $lista['Color activo']['tiene_video']);
        $this->assertSame(false, $lista['Color inactivo']['tiene_video']);
    }

    public function test_el_video_de_otro_producto_no_se_contagia(): void
    {
        $this->agregarVideo($this->producto('Uno'), 'v/uno.mp4');
        $this->producto('Dos');

        $lista = $this->tiendaPorTitulo();

        $this->assertSame(true, $lista['Uno']['tiene_video']);
        $this->assertSame(false, $lista['Dos']['tiene_video']);
    }

    public function test_listado_y_busqueda_y_pirotecnia_traen_el_campo(): void
    {
        $fuegos = Categoria::create(['nombre' => 'Fuegos Artificiales']);
        $torta = $this->producto('Torta Alfa');
        $torta->categorias()->attach($fuegos);
        $this->agregarVideo($torta, 'v/torta.mp4');

        $this->assertSame(true, $this->tiendaPorTitulo('/tienda?q=Torta')['Torta Alfa']['tiene_video']);
        $this->assertSame(true, $this->tiendaPorTitulo('/pirotecnia')['Torta Alfa']['tiene_video']);
        $this->assertSame(true, $this->tiendaPorTitulo('/tienda?categoria='.$fuegos->id)['Torta Alfa']['tiene_video']);
    }

    public function test_no_agrega_consultas_por_producto(): void
    {
        foreach (range(1, 3) as $i) {
            $this->agregarVideo($this->producto("P$i"), "v/$i.mp4");
        }
        $this->get('/tienda')->assertOk(); // calienta

        DB::flushQueryLog();
        DB::enableQueryLog();
        $this->get('/tienda')->assertOk();
        $con3 = count(DB::getQueryLog());
        DB::disableQueryLog();

        foreach (range(4, 9) as $i) {
            $this->agregarVideo($this->producto("P$i"), "v/$i.mp4");
        }

        DB::flushQueryLog();
        DB::enableQueryLog();
        $this->get('/tienda')->assertOk();
        $con9 = count(DB::getQueryLog());
        DB::disableQueryLog();

        $this->assertSame($con3, $con9);
    }

    public function test_combo_con_y_sin_video_en_la_seccion_y_en_la_pestana_de_combos(): void
    {
        $con = Combo::create(['titulo' => 'Combo con', 'precio' => 100, 'is_active' => true]);
        $con->media()->create(['tipo' => 'video', 'ruta' => 'v/combo.mp4', 'orden' => 0]);
        $vacio = Combo::create(['titulo' => 'Combo ruta vacia', 'precio' => 100, 'is_active' => true]);
        $vacio->media()->create(['tipo' => 'video', 'ruta' => '  ', 'orden' => 0]);
        $sin = Combo::create(['titulo' => 'Combo sin', 'precio' => 100, 'is_active' => true]);
        $sin->media()->create(['tipo' => 'imagen', 'ruta' => 'img/c.jpg', 'orden' => 0, 'is_principal' => true]);

        $seccion = collect($this->get('/tienda')->assertOk()->viewData('page')['props']['combos'])->keyBy('titulo');
        $pestana = collect($this->get('/tienda?filter=combos')->assertOk()->viewData('page')['props']['productos']['data'])->keyBy('titulo');

        foreach ([$seccion, $pestana] as $combos) {
            $this->assertSame(true, $combos['Combo con']['tiene_video']);
            $this->assertSame(false, $combos['Combo ruta vacia']['tiene_video']);
            $this->assertSame(false, $combos['Combo sin']['tiene_video']);
        }
    }

    public function test_la_home_trae_el_campo_en_destacados_y_pirotecnia(): void
    {
        $fuegos = Categoria::create(['nombre' => 'Fuegos Artificiales']);

        $destacadoCon = $this->producto('Destacado con', ['is_featured' => true]);
        $this->agregarVideo($destacadoCon, 'v/d.mp4');
        $this->producto('Destacado sin', ['is_featured' => true]);

        $pirotecniaCon = $this->producto('Pirotecnia con');
        $pirotecniaCon->categorias()->attach($fuegos);
        $this->agregarVideo($pirotecniaCon, 'v/p.mp4');
        $pirotecniaSin = $this->producto('Pirotecnia sin');
        $pirotecniaSin->categorias()->attach($fuegos);

        $props = $this->get('/')->assertOk()->viewData('page')['props'];
        $destacados = collect($props['productosDestacados'])->keyBy('titulo');
        $pirotecnia = collect($props['productosPirotecnia'])->keyBy('titulo');

        $this->assertSame(true, $destacados['Destacado con']['tiene_video']);
        $this->assertSame(false, $destacados['Destacado sin']['tiene_video']);
        $this->assertSame(true, $pirotecnia['Pirotecnia con']['tiene_video']);
        $this->assertSame(false, $pirotecnia['Pirotecnia sin']['tiene_video']);
    }

    public function test_el_listado_no_filtra_la_url_del_video(): void
    {
        $this->agregarVideo($this->producto('Con video'), 'productos/videos/secreto.mp4');

        $json = json_encode($this->get('/tienda')->assertOk()->viewData('page')['props']['productos']);

        $this->assertStringNotContainsString('secreto.mp4', $json);
    }
}
