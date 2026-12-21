<?php

namespace Tests\Feature;

use App\Models\Categoria;
use App\Models\ConfiguracionEnvio;
use App\Models\EscalaPrecio;
use App\Models\PlanPagoTarjeta;
use App\Models\Producto;
use App\Models\Subcategoria;
use App\Models\SucursalDeAtencion;
use App\Models\User;
use App\Services\CatalogoPreciosService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class CatalogoPreciosTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();

        $this->admin = User::factory()->create();
    }

    /** @param  array<string, mixed>  $parametros */
    private function catalogo(array $parametros = []): TestResponse
    {
        return $this->actingAs($this->admin)->get(route('productos.catalogo', $parametros));
    }

    private function producto(string $titulo, array $atributos = []): Producto
    {
        return Producto::factory()->create(['titulo' => $titulo, 'precio' => 1000, ...$atributos]);
    }

    private function escala(Producto $producto, int $cantidad, float $precio): void
    {
        EscalaPrecio::factory()->create([
            'producto_id' => $producto->id,
            'cantidad_minima' => $cantidad,
            'precio_unitario' => $precio,
        ]);
    }

    private function plan(int $cuotas, float $recargo = 0, bool $activo = true): void
    {
        PlanPagoTarjeta::create([
            'nombre' => "{$cuotas} cuotas",
            'cuotas' => $cuotas,
            'recargo_porcentaje' => $recargo,
            'orden' => $cuotas,
            'is_active' => $activo,
        ]);
    }

    /** @return array<string, array{string}> */
    public static function formatos(): array
    {
        return ['celular' => ['celular'], 'a4' => ['a4']];
    }

    // ------------------------------------------------------------------------------------------------------------------
    // Acceso
    // ------------------------------------------------------------------------------------------------------------------

    public function test_invitado_es_redirigido_al_login(): void
    {
        $this->get(route('productos.catalogo'))->assertRedirect(route('login'));
    }

    public function test_usuario_sin_rol_admin_recibe_403(): void
    {
        $this->actingAs(User::factory()->vendedor()->create())
            ->get(route('productos.catalogo'))
            ->assertForbidden();
    }

    public function test_la_ruta_no_la_captura_el_resource_de_productos(): void
    {
        $this->actingAs($this->admin)
            ->get('/admin/productos/catalogo')
            ->assertOk()
            ->assertViewIs('admin.catalogo')
            ->assertSee('Lista de precios');
    }

    public function test_es_una_pagina_interna_sin_pixel_de_meta(): void
    {
        config(['services.meta.pixel_id' => '123456789']);
        $this->app['env'] = 'production';

        $this->catalogo()->assertOk()->assertDontSee('fbq', false)->assertDontSee('123456789');
    }

    // ------------------------------------------------------------------------------------------------------------------
    // Qué productos salen y cómo se agrupan
    // ------------------------------------------------------------------------------------------------------------------

    #[DataProvider('formatos')]
    public function test_producto_inactivo_no_aparece_y_uno_sin_stock_si(string $formato): void
    {
        $this->producto('Bengala apagada', ['is_active' => false]);
        $this->producto('Bengala agotada', ['stock' => 0]);

        $this->catalogo(['formato' => $formato])
            ->assertOk()
            ->assertDontSee('Bengala apagada')
            ->assertSee('Bengala agotada');
    }

    #[DataProvider('formatos')]
    public function test_producto_en_dos_categorias_aparece_en_las_dos(string $formato): void
    {
        $humo = Categoria::create(['nombre' => 'Humo']);
        $velas = Categoria::create(['nombre' => 'Velas']);
        $this->producto('Candela doble')->categorias()->attach([$humo->id, $velas->id]);

        $respuesta = $this->catalogo(['formato' => $formato])->assertSeeInOrder(['<h2>Humo</h2>', 'Candela doble', '<h2>Velas</h2>', 'Candela doble'], false);

        $this->assertSame(2, substr_count($respuesta->getContent(), 'Candela doble'));
    }

    #[DataProvider('formatos')]
    public function test_producto_sin_categoria_va_a_otros_productos_al_final(string $formato): void
    {
        $humo = Categoria::create(['nombre' => 'Humo']);
        $this->producto('Pote de humo')->categorias()->attach($humo);
        $this->producto('Articulo suelto');

        $this->catalogo(['formato' => $formato])->assertSeeInOrder(['<h2>Humo</h2>', 'Pote de humo', '<h2>Otros productos</h2>', 'Articulo suelto'], false);
    }

    #[DataProvider('formatos')]
    public function test_categoria_sin_productos_activos_no_se_muestra(string $formato): void
    {
        $vacia = Categoria::create(['nombre' => 'Categoria vacia']);
        $this->producto('Oculto', ['is_active' => false])->categorias()->attach($vacia);

        $this->catalogo(['formato' => $formato])->assertDontSee('Categoria vacia')->assertSee('No hay productos activos');
    }

    #[DataProvider('formatos')]
    public function test_subcategorias_van_despues_de_los_productos_sin_subcategoria_y_se_repiten(string $formato): void
    {
        $maquinas = Categoria::create(['nombre' => 'Maquinas']);
        $chicas = Subcategoria::create(['nombre' => 'Chicas', 'categoria_id' => $maquinas->id]);
        $grandes = Subcategoria::create(['nombre' => 'Grandes', 'categoria_id' => $maquinas->id]);

        $enDos = $this->producto('Alfa en dos');
        $enDos->categorias()->attach($maquinas);
        $enDos->subcategorias()->attach([$chicas->id, $grandes->id]);
        $this->producto('Zeta general')->categorias()->attach($maquinas);

        $respuesta = $this->catalogo(['formato' => $formato])->assertSeeInOrder(
            ['<h2>Maquinas</h2>', 'Zeta general', '<h3>Chicas</h3>', 'Alfa en dos', '<h3>Grandes</h3>', 'Alfa en dos'],
            false
        );

        $this->assertSame(2, substr_count($respuesta->getContent(), 'Alfa en dos'));
    }

    #[DataProvider('formatos')]
    public function test_una_subcategoria_de_una_categoria_no_marcada_se_ignora(string $formato): void
    {
        $humo = Categoria::create(['nombre' => 'Humo']);
        $velas = Categoria::create(['nombre' => 'Velas']);
        $ajena = Subcategoria::create(['nombre' => 'Subcategoria ajena', 'categoria_id' => $velas->id]);

        $conCategoria = $this->producto('Con categoria');
        $conCategoria->categorias()->attach($humo);
        $conCategoria->subcategorias()->attach($ajena);
        $this->producto('Sin categoria')->subcategorias()->attach($ajena);

        $respuesta = $this->catalogo(['formato' => $formato])
            ->assertSeeInOrder(['<h2>Humo</h2>', 'Con categoria', '<h2>Otros productos</h2>', 'Sin categoria'], false)
            ->assertDontSee('<h2>Velas</h2>', false)
            ->assertDontSee('Subcategoria ajena');

        $this->assertSame(1, substr_count($respuesta->getContent(), 'Con categoria'));
    }

    #[DataProvider('formatos')]
    public function test_categorias_como_en_la_tienda_y_productos_de_la_a_a_la_z_sin_mandar_al_final_los_sin_stock(string $formato): void
    {
        // La tienda lista las categorías por orden de creación, no alfabético.
        $velas = Categoria::create(['nombre' => 'Velas']);
        $humo = Categoria::create(['nombre' => 'Humo']);
        $this->producto('bruma', ['stock' => 5])->categorias()->attach($velas);
        $this->producto('Zafiro')->categorias()->attach($velas);
        $this->producto('Ambar', ['stock' => 0])->categorias()->attach($velas);
        $this->producto('Niebla')->categorias()->attach($humo);

        $this->catalogo(['formato' => $formato])->assertSeeInOrder(['<h2>Velas</h2>', 'Ambar', 'bruma', 'Zafiro', '<h2>Humo</h2>', 'Niebla'], false);
    }

    #[DataProvider('formatos')]
    public function test_escalas_ordenadas_por_cantidad(string $formato): void
    {
        $conEscalas = $this->producto('A con escalas', ['precio' => 12000]);
        $this->escala($conEscalas, 50, 9500);
        $this->escala($conEscalas, 10, 11500);
        $this->escala($conEscalas, 20, 10900);
        $this->producto('B sin escalas');

        $this->catalogo(['formato' => $formato])->assertSeeInOrder([
            'A con escalas', '$12.000',
            '10+ u.: <b>$11.500</b> c/u', '20+ u.: <b>$10.900</b> c/u', '50+ u.: <b>$9.500</b> c/u',
            'B sin escalas',
        ], false);
    }

    // ------------------------------------------------------------------------------------------------------------------
    // Encabezado, avisos y pie
    // ------------------------------------------------------------------------------------------------------------------

    #[DataProvider('formatos')]
    public function test_la_fecha_es_la_de_argentina_y_no_la_de_la_app(string $formato): void
    {
        Carbon::setTestNow(Carbon::parse('2026-03-11 01:30:00', 'UTC'));

        $this->catalogo(['formato' => $formato])->assertSee('Actualizada al 10/03/2026')->assertDontSee('11/03/2026');
    }

    #[DataProvider('formatos')]
    public function test_aviso_de_cuotas_usa_el_maximo_de_los_planes_activos(string $formato): void
    {
        $this->plan(3);
        $this->plan(6, 15);
        $this->plan(12, 30, activo: false);

        $this->catalogo(['formato' => $formato])
            ->assertSee('Hasta 6 cuotas con tarjeta')
            ->assertSee('Las cuotas pueden tener recargo según el plan elegido');
    }

    #[DataProvider('formatos')]
    public function test_aviso_de_cuotas_sin_leyenda_de_recargo_si_ningun_plan_recarga(string $formato): void
    {
        $this->plan(3);

        $this->catalogo(['formato' => $formato])->assertSee('Hasta 3 cuotas con tarjeta')->assertDontSee('pueden tener recargo');
    }

    #[DataProvider('formatos')]
    public function test_aviso_de_cuotas_oculto_sin_planes_o_con_una_sola_cuota(string $formato): void
    {
        $this->catalogo(['formato' => $formato])->assertDontSee('cuotas con tarjeta');

        $this->plan(1, 10);
        $this->plan(6, 0, activo: false);

        $this->catalogo(['formato' => $formato])->assertDontSee('cuotas con tarjeta')->assertDontSee('pueden tener recargo');
    }

    #[DataProvider('formatos')]
    public function test_aviso_de_envio_gratis_segun_el_monto_minimo(string $formato): void
    {
        $this->catalogo(['formato' => $formato])->assertDontSee('Envío gratis');
        $this->assertDatabaseCount('configuracion_envio', 0);

        $configuracion = ConfiguracionEnvio::obtener();
        $this->catalogo(['formato' => $formato])->assertDontSee('Envío gratis');

        $configuracion->update(['monto_minimo' => 150000]);
        $this->catalogo(['formato' => $formato])->assertSee('Envío gratis en compras desde $150.000');
    }

    #[DataProvider('formatos')]
    public function test_el_pie_muestra_las_sucursales_activas_con_los_numeros_de_la_tabla(string $formato): void
    {
        SucursalDeAtencion::where('slug', 'buenos-aires')->update(['nombre' => 'Local Centro', 'whatsapp' => '5491100001111']);
        SucursalDeAtencion::where('slug', 'cordoba')->update(['nombre' => 'Local Sierras', 'whatsapp' => '5493510002222']);

        $this->catalogo(['formato' => $formato])
            ->assertSeeInOrder(['Local Centro', '+54 9 11 0000-1111', 'Local Sierras', '+54 9 351 000-2222'])
            ->assertDontSee('2793-0349')
            ->assertDontSee('676-6208');

        SucursalDeAtencion::where('slug', 'cordoba')->update(['activa' => false]);

        $this->catalogo(['formato' => $formato])->assertSee('Local Centro')->assertDontSee('Local Sierras')->assertDontSee('000-2222');
    }

    #[DataProvider('formatos')]
    public function test_sin_sucursales_en_la_tabla_no_muestra_ningun_numero_fijo(string $formato): void
    {
        DB::table('sucursal_provincias')->delete();
        SucursalDeAtencion::query()->delete();

        $this->catalogo(['formato' => $formato])->assertOk()->assertDontSee('WhatsApp')->assertDontSee('2793-0349');
    }

    #[DataProvider('formatos')]
    public function test_la_cantidad_de_consultas_no_depende_de_la_cantidad_de_productos(string $formato): void
    {
        $crear = function (int $cantidad, int $desde): void {
            for ($i = $desde; $i < $desde + $cantidad; $i++) {
                $categoria = Categoria::create(['nombre' => "Categoria {$i}"]);
                $subcategoria = Subcategoria::create(['nombre' => "Sub {$i}", 'categoria_id' => $categoria->id]);
                $producto = $this->producto("Producto {$i}");
                $producto->categorias()->attach($categoria);
                $producto->subcategorias()->attach($subcategoria);
                $this->escala($producto, 10, 900);
            }
        };

        $contar = function () use ($formato): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->catalogo(['formato' => $formato])->assertOk();
            DB::disableQueryLog();

            return count(DB::getQueryLog());
        };

        $crear(3, 0);
        $conTres = $contar();

        $crear(27, 3);
        $conTreinta = $contar();

        $this->assertSame($conTres, $conTreinta);
    }

    // ------------------------------------------------------------------------------------------------------------------
    // Ajuste porcentual
    // ------------------------------------------------------------------------------------------------------------------

    private function productoConEscala(): Producto
    {
        $producto = $this->producto('Chispa de prueba', ['precio' => 10900]);
        $this->escala($producto, 20, 5800);

        return $producto;
    }

    #[DataProvider('formatos')]
    public function test_sin_ajuste_o_con_cero_salen_los_precios_de_lista(string $formato): void
    {
        $this->productoConEscala();

        foreach ([[], ['ajuste' => 0], ['ajuste' => '']] as $parametros) {
            $this->catalogo(['formato' => $formato, ...$parametros])
                ->assertOk()
                ->assertSee('$10.900')
                ->assertSee('$5.800')
                ->assertDontSee('de descuento sobre lista');
        }
    }

    #[DataProvider('formatos')]
    public function test_el_descuento_se_aplica_al_precio_y_a_las_escalas_sin_acumularse_ni_tocar_la_base(string $formato): void
    {
        $producto = $this->productoConEscala();

        foreach ([1, 2] as $generacion) {
            $this->catalogo(['formato' => $formato, 'ajuste' => -20])
                ->assertSee('$8.720')
                ->assertSee('20+ u.: <b>$4.640</b> c/u', false)
                ->assertDontSee('$10.900')
                ->assertDontSee('$5.800');
        }

        $this->assertSame('10900.00', $producto->fresh()->precio);
        $this->assertSame('5800.00', $producto->escalasPrecio()->first()->precio_unitario);
    }

    #[DataProvider('formatos')]
    public function test_el_aumento_se_aplica_y_no_muestra_leyenda(string $formato): void
    {
        $this->productoConEscala();

        $this->catalogo(['formato' => $formato, 'ajuste' => 10])
            ->assertSee('$11.990')
            ->assertSee('$6.380')
            ->assertDontSee('de descuento sobre lista');
    }

    #[DataProvider('redondeos')]
    public function test_redondea_al_peso_entero_con_la_mitad_hacia_arriba(string $precio, float $ajuste, int $esperado): void
    {
        $this->assertSame($esperado, CatalogoPreciosService::precioAjustado($precio, $ajuste));
    }

    /** @return array<string, array{string, float, int}> */
    public static function redondeos(): array
    {
        return [
            'sin ajuste' => ['10900.00', 0, 10900],
            'medio peso sube' => ['1005.00', 10, 1106],
            'menos de medio baja' => ['1004.00', 10, 1104],
            'medio exacto que en flotante queda abajo' => ['1.00', -50, 1],
            'descuento con decimales' => ['10000.00', -12.55, 8745],
            'aumento del 100%' => ['1234.50', 100, 2469],
            'centavos sin ajuste' => ['99.50', 0, 100],
        ];
    }

    #[DataProvider('formatos')]
    public function test_la_leyenda_del_descuento_se_muestra_por_defecto_y_se_puede_ocultar(string $formato): void
    {
        $this->productoConEscala();

        $this->catalogo(['formato' => $formato, 'ajuste' => -20])->assertSee('Precios con 20% de descuento sobre lista');
        $this->catalogo(['formato' => $formato, 'ajuste' => -12.5])->assertSee('Precios con 12,5% de descuento sobre lista');
        $this->catalogo(['formato' => $formato, 'ajuste' => -20, 'leyenda' => 0])
            ->assertSee('$8.720')
            ->assertDontSee('de descuento sobre lista');
    }

    #[DataProvider('formatos')]
    public function test_valido_hasta_se_muestra_solo_si_viene(string $formato): void
    {
        $this->catalogo(['formato' => $formato])->assertDontSee('Válido hasta');

        $this->catalogo(['formato' => $formato, 'valido_hasta' => '2027-01-05'])->assertSee('Válido hasta 05/01/2027');
    }

    #[DataProvider('formatos')]
    public function test_el_pie_avisa_que_los_precios_pueden_cambiar_y_con_ajuste_no_dice_precio_de_lista(string $formato): void
    {
        $this->productoConEscala();

        foreach ([-20, 10] as $ajuste) {
            $respuesta = $this->catalogo(['formato' => $formato, 'ajuste' => $ajuste])->assertSee('Los precios pueden cambiar sin previo aviso');

            $this->assertStringNotContainsStringIgnoringCase('precio de lista', $respuesta->getContent());
        }
    }

    #[DataProvider('parametrosInvalidos')]
    public function test_un_parametro_invalido_devuelve_un_error_claro(array $parametros, string $mensaje): void
    {
        $this->productoConEscala();

        $this->catalogo($parametros)
            ->assertStatus(422)
            ->assertSee('No se pudo generar el catálogo')
            ->assertSee($mensaje)
            ->assertDontSee('Chispa de prueba');
    }

    /** @return array<string, array{array<string, mixed>, string}> */
    public static function parametrosInvalidos(): array
    {
        return [
            'texto' => [['ajuste' => 'veinte'], 'El ajuste tiene que ser un número'],
            '-100' => [['ajuste' => -100], 'entre -90'],
            '1000' => [['ajuste' => 1000], 'entre -90'],
            'tres decimales' => [['ajuste' => '10.555'], 'hasta 2 decimales'],
            'lista' => [['ajuste' => [10]], 'El ajuste tiene que ser un número'],
            'fecha' => [['valido_hasta' => '31/12/2026'], 'La fecha de «Válido hasta» no es válida'],
            'formato desconocido' => [['formato' => 'carta'], 'El formato tiene que ser «celular» o «a4»'],
            'formato como lista' => [['formato' => ['a4']], 'El formato tiene que ser «celular» o «a4»'],
        ];
    }

    #[DataProvider('formatos')]
    public function test_acepta_los_extremos_del_rango(string $formato): void
    {
        $this->productoConEscala();

        $this->catalogo(['formato' => $formato, 'ajuste' => -90])->assertOk()->assertSee('$1.090');
        $this->catalogo(['formato' => $formato, 'ajuste' => 100])->assertOk()->assertSee('$21.800');
    }

    // ------------------------------------------------------------------------------------------------------------------
    // Formatos
    // ------------------------------------------------------------------------------------------------------------------

    public function test_sin_formato_usa_celular(): void
    {
        $this->productoConEscala();

        foreach ([[], ['formato' => '']] as $parametros) {
            $this->catalogo($parametros)
                ->assertOk()
                ->assertViewHas('formato', 'celular')
                ->assertSee('size: 110mm 196mm', false)
                ->assertSee('producto-tarjeta', false)
                ->assertDontSee('<table>', false);
        }
    }

    #[DataProvider('tamanosDePagina')]
    public function test_cada_formato_tiene_su_tamano_de_pagina(string $formato, string $regla): void
    {
        $html = $this->catalogo(['formato' => $formato])->assertOk()->assertSee($regla, false)->getContent();

        // Una sola regla @page: si quedaran las dos, ganaría la última.
        $this->assertSame(1, substr_count($html, '@page'));
    }

    /** @return array<string, array{string, string}> */
    public static function tamanosDePagina(): array
    {
        return [
            'celular' => ['celular', '@page { size: 110mm 196mm; margin: 5mm; }'],
            'a4' => ['a4', '@page { size: A4; margin: 12mm 10mm 14mm; }'],
        ];
    }

    #[DataProvider('formatos')]
    public function test_un_link_de_whatsapp_por_sucursal_activa_y_solo_con_digitos(string $formato): void
    {
        SucursalDeAtencion::where('slug', 'buenos-aires')->update(['whatsapp' => '+54 9 11 0000-1111']);
        SucursalDeAtencion::where('slug', 'cordoba')->update(['whatsapp' => '5493510002222']);

        $html = $this->catalogo(['formato' => $formato])
            ->assertSee('href="https://wa.me/5491100001111"', false)
            ->assertSee('href="https://wa.me/5493510002222"', false)
            ->getContent();

        $this->assertSame(2, substr_count($html, 'https://wa.me/'));

        SucursalDeAtencion::where('slug', 'cordoba')->update(['activa' => false]);

        $html = $this->catalogo(['formato' => $formato])->assertDontSee('5493510002222')->getContent();

        $this->assertSame(1, substr_count($html, 'https://wa.me/'));
    }

    public function test_el_formato_celular_tiene_un_boton_por_sucursal_y_no_repite_guiones(): void
    {
        $this->producto('Sin escalas');

        $this->catalogo()
            ->assertSeeInOrder(['Escribinos por WhatsApp · Buenos Aires', 'Escribinos por WhatsApp · Córdoba'])
            ->assertDontSee('—')
            ->assertDontSee('<ul', false)
            ->assertDontSee('Precio por cantidad');
    }

    public function test_el_formato_a4_conserva_la_tabla_de_tres_columnas(): void
    {
        $this->producto('Sin escalas');

        $this->catalogo(['formato' => 'a4'])
            ->assertSeeInOrder(['<table>', 'Producto', 'Precio x unidad', 'Precio por cantidad', 'Sin escalas', '—', 'Consultas por WhatsApp:'], false)
            ->assertDontSee('producto-tarjeta', false)
            ->assertDontSee('boton-contacto', false);
    }

    // ------------------------------------------------------------------------------------------------------------------
    // Marca
    // ------------------------------------------------------------------------------------------------------------------

    #[DataProvider('formatos')]
    public function test_el_html_es_de_chisperio_y_no_identifica_a_chispas_frias(string $formato): void
    {
        $categoria = Categoria::create(['nombre' => 'Maquinas']);
        $producto = $this->producto('Pistola de prueba');
        $producto->categorias()->attach($categoria);
        $this->escala($producto, 10, 900);
        $this->plan(6, 10);
        ConfiguracionEnvio::obtener()->update(['monto_minimo' => 150000]);

        $paginas = [
            $this->catalogo(['formato' => $formato, 'ajuste' => -20, 'valido_hasta' => '2027-01-05'])->assertOk()->getContent(),
            $this->catalogo(['formato' => $formato, 'ajuste' => 'x'])->assertStatus(422)->getContent(),
        ];

        $prohibidas = [
            // Nombre, dominio y redes.
            'chispas fr', 'chispas-fr', 'chispasfr', 'chispas_fr',
            // WhatsApp.
            '5491178886833', '7888-6833', '1178886833',
            // Colores.
            '#0f2b4c', '#1d9bd8', '#e8f5fc', '#bfe3f5', '#d9e2ea',
        ];

        foreach ($paginas as $html) {
            $this->assertStringContainsString('Chisperío', $html);

            foreach ($prohibidas as $cadena) {
                $this->assertStringNotContainsStringIgnoringCase($cadena, $html);
            }
        }

        $this->assertStringContainsString('/images/logo-chisperio.png', $paginas[0]);
        $this->assertStringContainsString('#6000ca', $paginas[0]);
    }
}
