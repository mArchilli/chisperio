<?php

namespace Tests\Feature\Rukoz;

use App\Enums\Sucursal;
use App\Models\Pedido;
use App\Models\Producto;
use App\Models\SucursalDeAtencion;
use App\Models\User;
use App\Rukoz\EspejoStock;
use App\Services\SucursalesService;
use App\Support\Provincias;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Rukoz\CoreClient\Eventos\StockActualizado;
use Tests\Support\CentralDePrueba;
use Tests\TestCase;

/**
 * La configuración de sucursales usada de punta a punta: el checkout (sucursal por provincia, retiro solo en sucursales activas),
 * el punto que viaja al Central, la reasignación al editar la provincia de un pedido, y qué vendedor ve cada pedido cuando el admin
 * reasigna una provincia o cambia el punto.
 */
class SucursalesEnElCheckoutTest extends TestCase
{
    use RefreshDatabase;

    private CentralDePrueba $central;

    protected function setUp(): void
    {
        parent::setUp();

        $this->central = CentralDePrueba::instalar();
        Event::listen(StockActualizado::class, [EspejoStock::class, 'alActualizarse']);
    }

    protected function tearDown(): void
    {
        $this->assertSame([], $this->central->erroresDeContrato, 'La web mandó un body que el Central rechazaría');

        parent::tearDown();
    }

    private function comprar(array $extra = []): Pedido
    {
        $producto = Producto::factory()->create(['precio' => 1000, 'stock' => 50]);
        $respuesta = $this->postJson('/checkout', [
            'tipo_entrega' => 'envio',
            'cliente_nombre' => 'Ana Pérez',
            'cliente_telefono' => '1155551234',
            'cliente_provincia' => 'Buenos Aires',
            'items' => [['producto_id' => $producto->id, 'cantidad' => 1]],
            ...$extra,
        ]);
        $respuesta->assertCreated();

        return Pedido::findOrFail($respuesta->json('id'));
    }

    private function ultimoPost(): array
    {
        $llamadas = $this->central->llamadasA('POST', '#^/pedidos$#');
        $this->assertNotEmpty($llamadas);

        return end($llamadas)[2];
    }

    /** El admin guarda la pantalla «Sucursales» con estos cambios sobre lo vigente. */
    private function configurar(array $sucursales = [], array $provincias = []): void
    {
        $servicio = app(SucursalesService::class);
        $servicio->olvidar();

        $filas = array_map(fn (array $s) => [
            'id' => $s['id'], 'nombre' => $s['nombre'], 'whatsapp' => $s['whatsapp'], 'punto' => $s['punto'] ?? '', 'activa' => $s['activa'],
            ...($sucursales[$s['slug']] ?? []),
        ], $servicio->todas());

        $asignadas = [];

        foreach ($servicio->asignacion() as $p) {
            $asignadas[$p['nombre']] = $p['sucursal'];
        }

        $this->actingAs(User::factory()->create())
            ->put(route('sucursales.update'), ['sucursales' => $filas, 'provincias' => [...$asignadas, ...$provincias]])
            ->assertSessionHasNoErrors();

        $this->app['auth']->forgetGuards();
    }

    // ------------------------------------------------------------------------------------------------------------------
    // Checkout: provincia → sucursal, WhatsApp y punto
    // ------------------------------------------------------------------------------------------------------------------

    public function test_un_pedido_de_buenos_aires_va_a_la_sucursal_el_whatsapp_y_el_punto_de_buenos_aires(): void
    {
        $pedido = $this->comprar(['cliente_provincia' => 'Buenos Aires']);

        $this->assertSame(Sucursal::BuenosAires, $pedido->sucursal);
        $this->assertSame('BA', $this->ultimoPost()['punto']);
        $this->assertSame('BA', $pedido->rukoz_punto);

        // El WhatsApp destino lo toma el checkout de la configuración: el de la sucursal que atiende esa provincia.
        $this->get('/checkout')->assertInertia(fn ($page) => $page
            ->where('sucursalesConfig.sucursales.0.numero', '5491127930349')
            ->where('sucursalesConfig.provincias', fn ($provincias) => collect($provincias)->firstWhere('nombre', 'Buenos Aires')['sucursal'] === 'buenos-aires'));
    }

    public function test_cambiar_una_provincia_de_sucursal_en_el_admin_manda_el_siguiente_pedido_a_la_otra(): void
    {
        $antes = $this->comprar(['cliente_provincia' => 'Mendoza']);
        $this->assertSame(Sucursal::Cordoba, $antes->sucursal);
        $this->assertSame('CBA', $this->ultimoPost()['punto']);

        $this->configurar([], ['Mendoza' => 'buenos-aires']);

        $despues = $this->comprar(['cliente_provincia' => 'Mendoza']);
        $this->assertSame(Sucursal::BuenosAires, $despues->sucursal);
        $this->assertSame('BA', $this->ultimoPost()['punto']);
        $this->assertSame('BA', $despues->rukoz_punto);

        // El pedido anterior no se movió: conserva su sucursal.
        $this->assertSame(Sucursal::Cordoba, $antes->fresh()->sucursal);

        // Y el checkout le dice al cliente a qué WhatsApp va ahora Mendoza.
        $this->get('/checkout')->assertInertia(fn ($page) => $page
            ->where('sucursalesConfig.provincias', fn ($provincias) => collect($provincias)->firstWhere('nombre', 'Mendoza')['sucursal'] === 'buenos-aires'));
    }

    public function test_cambiar_el_punto_de_una_sucursal_cambia_el_punto_que_viaja_al_central(): void
    {
        $this->configurar(['buenos-aires' => ['punto' => '']]);

        $this->comprar(['cliente_provincia' => 'Buenos Aires']);

        $this->assertArrayNotHasKey('punto', $this->ultimoPost(), 'Sin código no se manda punto: rige el predeterminado del Central');
    }

    public function test_un_retiro_va_a_la_oficina_elegida_y_su_punto(): void
    {
        $pedido = $this->comprar(['tipo_entrega' => 'retiro', 'cliente_provincia' => null, 'sucursal' => 'cordoba']);

        $this->assertSame(Sucursal::Cordoba, $pedido->sucursal);
        $this->assertSame('CBA', $this->ultimoPost()['punto']);
    }

    public function test_para_retirar_solo_se_aceptan_sucursales_activas(): void
    {
        $this->configurar(['cordoba' => ['activa' => false]], array_fill_keys(Provincias::TODAS, 'buenos-aires'));

        $producto = Producto::factory()->create(['precio' => 1000, 'stock' => 5]);
        $base = ['tipo_entrega' => 'retiro', 'cliente_nombre' => 'Ana Pérez', 'cliente_telefono' => '1155551234', 'items' => [['producto_id' => $producto->id, 'cantidad' => 1]]];

        $this->postJson('/checkout', [...$base, 'sucursal' => 'cordoba'])->assertStatus(422)->assertJsonValidationErrors('sucursal');
        $this->postJson('/checkout', [...$base, 'sucursal' => 'buenos-aires'])->assertCreated();

        // Y la tienda ya no la ofrece.
        $this->get('/checkout')->assertInertia(fn ($page) => $page->where('sucursalesConfig.sucursales.1.activa', false));
    }

    // ------------------------------------------------------------------------------------------------------------------
    // Editar la provincia de un pedido en el admin: reasignación con aviso
    // ------------------------------------------------------------------------------------------------------------------

    public function test_editar_la_provincia_de_un_pedido_usa_la_asignacion_configurada(): void
    {
        $this->configurar([], ['Salta' => 'buenos-aires']);
        $pedido = $this->comprar(['cliente_provincia' => 'Neuquén']);
        $this->assertSame(Sucursal::BuenosAires, $pedido->sucursal);

        // Salta ahora la atiende Buenos Aires: cambiar a Salta no mueve el pedido.
        $this->actingAs(User::factory()->create())
            ->patch(route('pedidos.cliente', $pedido), ['cliente_nombre' => 'Ana Pérez', 'cliente_provincia' => 'Salta'])
            ->assertSessionHasNoErrors();
        $this->assertSame(Sucursal::BuenosAires, $pedido->fresh()->sucursal);

        // Tucumán sigue en Córdoba: cambiar a Tucumán lo mueve, con aviso.
        $this->actingAs(User::factory()->create())
            ->patch(route('pedidos.cliente', $pedido), ['cliente_nombre' => 'Ana Pérez', 'cliente_provincia' => 'Tucumán'])
            ->assertSessionHas('success', fn (string $m) => str_contains($m, 'pasó a la sucursal Córdoba') && str_contains($m, 'CBA'));
        $this->assertSame(Sucursal::Cordoba, $pedido->fresh()->sucursal);
        $this->assertSame('CBA', $pedido->fresh()->rukoz_punto);
    }

    // ------------------------------------------------------------------------------------------------------------------
    // Visibilidad por vendedor
    // ------------------------------------------------------------------------------------------------------------------

    public function test_cada_vendedor_ve_solo_los_pedidos_de_su_sucursal_y_lo_reasignado_cambia_para_los_nuevos(): void
    {
        $deBuenosAires = User::factory()->vendedor()->create(['sucursal' => Sucursal::BuenosAires]);
        $deCordoba = User::factory()->vendedor()->create(['sucursal' => Sucursal::Cordoba]);

        $viejo = $this->comprar(['cliente_provincia' => 'Mendoza']);   // Córdoba
        $this->configurar([], ['Mendoza' => 'buenos-aires']);
        $nuevo = $this->comprar(['cliente_provincia' => 'Mendoza']);   // ahora Buenos Aires

        // Listado
        $this->actingAs($deBuenosAires)->get(route('pedidos.index', ['estado' => 'todos']))
            ->assertInertia(fn ($page) => $page->has('pedidos.data', 1)->where('pedidos.data.0.id', $nuevo->id));
        $this->actingAs($deCordoba)->get(route('pedidos.index', ['estado' => 'todos']))
            ->assertInertia(fn ($page) => $page->has('pedidos.data', 1)->where('pedidos.data.0.id', $viejo->id));

        // Acceso directo por URL
        $this->actingAs($deBuenosAires)->get(route('pedidos.show', $nuevo))->assertOk();
        $this->actingAs($deBuenosAires)->get(route('pedidos.show', $viejo))->assertForbidden();
        $this->actingAs($deCordoba)->get(route('pedidos.show', $viejo))->assertOk();
        $this->actingAs($deCordoba)->get(route('pedidos.show', $nuevo))->assertForbidden();
    }

    public function test_el_filtro_del_admin_y_los_rotulos_usan_el_nombre_configurado(): void
    {
        $this->configurar(['cordoba' => ['nombre' => 'Córdoba Capital']]);

        $this->assertSame('Córdoba Capital', Sucursal::Cordoba->label());
        $this->assertSame('Buenos Aires', Sucursal::BuenosAires->label());
        $this->assertSame('Córdoba Capital', SucursalDeAtencion::where('slug', 'cordoba')->value('nombre'));
    }
}
