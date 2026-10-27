<?php

namespace Tests\Feature\Rukoz;

use App\Enums\Sucursal;
use App\Models\Pedido;
use App\Models\Producto;
use App\Models\User;
use App\Rukoz\EspejoStock;
use App\Rukoz\EstadoDesdeCentral;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Rukoz\CoreClient\Eventos\PedidoActualizado;
use Rukoz\CoreClient\Eventos\StockActualizado;
use Tests\Support\CentralDePrueba;
use Tests\TestCase;

/**
 * Checkout mínimo — completar los datos del cliente después de la compra:
 *  - guardarlos desde la ficha (PATCH admin/pedidos/{pedido}/cliente) con el PUT al Central, que reenvía las líneas actuales;
 *  - el bloqueo de «Confirmar venta» para un envío sin DNI, localidad, CP y teléfono, y poder completarlos en el mismo paso;
 *  - un retiro en oficina se confirma sin nada de eso y la forma de envío se preselecciona según lo que eligió el cliente.
 */
class DatosDelClienteTest extends TestCase
{
    use RefreshDatabase;

    private CentralDePrueba $central;

    protected function setUp(): void
    {
        parent::setUp();

        $this->central = CentralDePrueba::instalar();
        config(['integracion.confirmacion' => true]);
        Event::listen(StockActualizado::class, [EspejoStock::class, 'alActualizarse']);
        Event::listen(PedidoActualizado::class, [EstadoDesdeCentral::class, 'alActualizarse']);
    }

    protected function tearDown(): void
    {
        $this->assertSame([], $this->central->erroresDeContrato, 'La web mandó un body que el Central rechazaría');

        parent::tearDown();
    }

    private function vendedor(array $extra = []): User
    {
        return User::factory()->create(['rukoz_vendedor_id' => '7', ...$extra]);
    }

    /** Un pedido como el que deja el checkout mínimo: nombre, teléfono y provincia (envío) o oficina (retiro). */
    private function comprar(array $extra = []): Pedido
    {
        $producto = Producto::factory()->create(['titulo' => 'Chispa', 'precio' => 1000, 'stock' => 50]);
        $respuesta = $this->postJson('/checkout', [
            'tipo_entrega' => 'envio',
            'cliente_nombre' => 'Ana Pérez',
            'cliente_telefono' => '1155551234',
            'cliente_provincia' => 'Buenos Aires',
            'items' => [['producto_id' => $producto->id, 'cantidad' => 2]],
            ...$extra,
        ]);
        $respuesta->assertCreated();

        return Pedido::findOrFail($respuesta->json('id'));
    }

    private function comprarRetiro(): Pedido
    {
        return $this->comprar(['tipo_entrega' => 'retiro', 'cliente_provincia' => null, 'sucursal' => 'cordoba']);
    }

    private function guardarDatos(Pedido $pedido, array $datos, ?User $usuario = null)
    {
        return $this->actingAs($usuario ?? $this->vendedor())->patch(route('pedidos.cliente', $pedido), $datos);
    }

    private function confirmar(Pedido $pedido, array $datos = [], int $formaEnvio = 1)
    {
        return $this->actingAs($this->vendedor())->post(route('pedidos.confirmar', $pedido), [
            'pagos' => [],
            'envio' => ['forma_envio_id' => $formaEnvio, 'costo_cobrado' => $formaEnvio === 1 ? 5000 : 0, 'es_gratis' => false, 'transportista_id' => $formaEnvio === 1 ? 1 : null],
            ...$datos,
        ]);
    }

    private function datosCompletos(array $extra = []): array
    {
        return ['cliente_dni' => '30111222', 'cliente_ciudad' => 'Rosario', 'cliente_codigo_postal' => '2000', 'cliente_telefono' => '1155551234', ...$extra];
    }

    private function puts(): array
    {
        return $this->central->llamadasA('PUT', '#^/pedidos/#');
    }

    private function ultimoPut(): array
    {
        $puts = $this->puts();
        $this->assertNotEmpty($puts, 'No hubo ningún PUT al Central');

        return end($puts)[2];
    }

    private function confirmaciones(): array
    {
        return $this->central->llamadasA('POST', '#^/pedidos/[^/]+/confirmar$#');
    }

    // ------------------------------------------------------------------------------------------------------------------
    // Guardar los datos desde la ficha
    // ------------------------------------------------------------------------------------------------------------------

    public function test_guardar_los_datos_hace_el_put_con_las_lineas_actuales_y_no_las_toca(): void
    {
        $pedido = $this->comprar();
        $lineasAntes = $pedido->items->map->only(['id', 'producto_id', 'cantidad', 'precio_unitario', 'subtotal'])->all();
        $totalAntes = $pedido->total;

        $this->guardarDatos($pedido, ['cliente_nombre' => 'Ana Pérez', 'cliente_dni' => '30111222', 'cliente_ciudad' => 'Rosario', 'cliente_codigo_postal' => '2000', 'cliente_telefono' => '1155551234'])
            ->assertRedirect(route('pedidos.show', $pedido))
            ->assertSessionHasNoErrors()
            ->assertSessionHas('success', 'Datos del cliente guardados.');

        $pedido->refresh();
        $this->assertSame('30111222', $pedido->cliente_dni);
        $this->assertSame('Rosario', $pedido->cliente_ciudad);
        $this->assertSame('2000', $pedido->cliente_codigo_postal);
        $this->assertSame(2, $pedido->rukoz_version, 'Un cambio real sube la versión del Central');
        $this->assertNull($pedido->editado_at, 'Completar los datos no es «editar» el pedido');
        $this->assertEquals($lineasAntes, $pedido->items()->get()->map->only(['id', 'producto_id', 'cantidad', 'precio_unitario', 'subtotal'])->all());
        $this->assertSame($totalAntes, $pedido->total);

        // El PUT lleva TODAS las líneas (el Central reemplaza el pedido completo) y los datos nuevos del cliente.
        $put = $this->ultimoPut();
        $this->assertSame($pedido->rukoz_ref, $put['external_ref']);
        $this->assertCount(1, $put['items']);
        $this->assertSame(2, $put['items'][0]['cantidad']);
        $this->assertSame('30111222', $put['cliente']['dni']);
        $this->assertSame('Rosario', $put['cliente']['localidad']);
        $this->assertSame('2000', $put['cliente']['cp']);
    }

    public function test_guardar_los_mismos_datos_no_sube_la_version(): void
    {
        $pedido = $this->comprar();

        $this->guardarDatos($pedido, ['cliente_nombre' => 'Ana Pérez', 'cliente_telefono' => '1155551234', 'cliente_provincia' => 'Buenos Aires'])->assertSessionHasNoErrors();

        $this->assertSame(1, $pedido->fresh()->rukoz_version);
    }

    public function test_cambiar_la_provincia_a_otra_zona_pasa_el_pedido_a_la_otra_sucursal_y_avisa(): void
    {
        $pedido = $this->comprar();
        $this->assertSame(Sucursal::BuenosAires, $pedido->sucursal);

        $this->guardarDatos($pedido, ['cliente_nombre' => 'Ana Pérez', 'cliente_provincia' => 'Mendoza'])
            ->assertSessionHasNoErrors()
            ->assertSessionHas('success', fn (string $mensaje) => str_contains($mensaje, 'pasó a la sucursal Córdoba') && str_contains($mensaje, 'CBA'));

        $pedido->refresh();
        $this->assertSame(Sucursal::Cordoba, $pedido->sucursal);
        $this->assertSame('CBA', $pedido->rukoz_punto);
        $this->assertSame('CBA', $this->ultimoPut()['punto']);
    }

    public function test_la_provincia_no_mueve_un_retiro_de_oficina(): void
    {
        $pedido = $this->comprarRetiro();
        $this->assertSame(Sucursal::Cordoba, $pedido->sucursal);

        $this->guardarDatos($pedido, ['cliente_nombre' => 'Ana Pérez', 'cliente_provincia' => 'Buenos Aires'])->assertSessionHasNoErrors();

        $this->assertSame(Sucursal::Cordoba, $pedido->fresh()->sucursal, 'Retira en la oficina que eligió');
    }

    public function test_un_vendedor_de_otra_sucursal_no_puede_guardar_los_datos(): void
    {
        $pedido = $this->comprar();
        $deCordoba = User::factory()->vendedor()->create(['sucursal' => Sucursal::Cordoba, 'rukoz_vendedor_id' => '9']);

        $this->guardarDatos($pedido, ['cliente_nombre' => 'Otro'], $deCordoba)->assertForbidden();

        $this->assertSame('Ana Pérez', $pedido->fresh()->cliente_nombre);
    }

    public function test_un_pedido_confirmado_no_acepta_cambios_de_datos(): void
    {
        $pedido = $this->comprar();
        $this->confirmar($pedido, ['cliente' => $this->datosCompletos()])->assertSessionHasNoErrors();

        $this->guardarDatos($pedido, ['cliente_nombre' => 'Ana Pérez', 'cliente_dni' => '1'])->assertSessionHasErrors('estado');

        $this->assertSame('30111222', $pedido->fresh()->cliente_dni);
    }

    public function test_si_el_central_rechaza_el_put_no_se_guarda_nada(): void
    {
        $pedido = $this->comprar();
        $this->central->caido = true;

        $this->guardarDatos($pedido, ['cliente_nombre' => 'Ana Pérez', 'cliente_dni' => '30111222'])->assertSessionHasErrors('estado');

        $this->assertNull($pedido->fresh()->cliente_dni);
    }

    public function test_el_telefono_que_se_guarda_tiene_que_ser_valido(): void
    {
        $pedido = $this->comprar();

        $this->guardarDatos($pedido, ['cliente_nombre' => 'Ana Pérez', 'cliente_telefono' => '123'])->assertSessionHasErrors('cliente_telefono');
    }

    // ------------------------------------------------------------------------------------------------------------------
    // Confirmar venta
    // ------------------------------------------------------------------------------------------------------------------

    public function test_un_envio_sin_datos_no_se_confirma_y_dice_que_falta(): void
    {
        $pedido = $this->comprar();

        $respuesta = $this->confirmar($pedido);

        $respuesta->assertSessionHasErrors(['confirmacion', 'cliente.cliente_dni', 'cliente.cliente_ciudad', 'cliente.cliente_codigo_postal']);
        $this->assertStringContainsString('DNI, localidad, código postal', session('errors')->first('confirmacion'));
        $this->assertSame([], $this->confirmaciones(), 'No se llamó al Central');
        $this->assertNull($pedido->fresh()->confirmado_at);
    }

    public function test_los_datos_completados_en_el_modal_se_guardan_con_el_put_antes_de_confirmar(): void
    {
        $pedido = $this->comprar();

        $this->confirmar($pedido, ['cliente' => $this->datosCompletos()])
            ->assertRedirect(route('pedidos.show', $pedido))
            ->assertSessionHasNoErrors()
            ->assertSessionHas('success');

        $pedido->refresh();
        $this->assertSame('30111222', $pedido->cliente_dni);
        $this->assertSame('Rosario', $pedido->cliente_ciudad);
        $this->assertNotNull($pedido->confirmado_at);
        $this->assertCount(1, $this->confirmaciones());

        // Orden: primero el PUT con los datos, después el confirmar.
        $put = $this->ultimoPut();
        $this->assertSame('30111222', $put['cliente']['dni']);
        $this->assertSame('2000', $put['cliente']['cp']);
    }

    public function test_un_envio_con_los_datos_ya_cargados_se_confirma_sin_otro_put(): void
    {
        $pedido = $this->comprar(['cliente_dni' => '30111222', 'cliente_ciudad' => 'Rosario', 'cliente_codigo_postal' => '2000']);
        $putsAntes = count($this->puts());

        $this->confirmar($pedido)->assertSessionHasNoErrors();

        $this->assertNotNull($pedido->fresh()->confirmado_at);
        $this->assertCount($putsAntes, $this->puts(), 'No había nada que guardar');
    }

    public function test_falta_un_solo_dato_y_no_se_confirma(): void
    {
        $pedido = $this->comprar();

        $this->confirmar($pedido, ['cliente' => $this->datosCompletos(['cliente_codigo_postal' => ''])])
            ->assertSessionHasErrors(['confirmacion', 'cliente.cliente_codigo_postal']);

        $this->assertSame([], $this->confirmaciones());
    }

    public function test_un_retiro_en_oficina_se_confirma_sin_ningun_dato_de_envio(): void
    {
        $pedido = $this->comprarRetiro();
        $this->assertNull($pedido->cliente_dni);

        $this->confirmar($pedido, [], formaEnvio: 2)->assertRedirect(route('pedidos.show', $pedido))->assertSessionHasNoErrors();

        $this->assertNotNull($pedido->fresh()->confirmado_at);
        $this->assertCount(1, $this->confirmaciones());
    }

    public function test_el_modal_recibe_el_tipo_de_entrega_y_los_datos_actuales(): void
    {
        $envio = $this->comprar(['cliente_dni' => '30111222']);
        $retiro = $this->comprarRetiro();
        $usuario = $this->vendedor();

        $this->actingAs($usuario)->getJson(route('pedidos.confirmacion', $envio))
            ->assertOk()
            ->assertJsonPath('tipo_entrega', 'envio')
            ->assertJsonPath('cliente.cliente_dni', '30111222')
            ->assertJsonPath('cliente.cliente_ciudad', null)
            ->assertJsonPath('datos_requeridos.cliente_codigo_postal', 'código postal');

        $this->actingAs($usuario)->getJson(route('pedidos.confirmacion', $retiro))
            ->assertOk()
            ->assertJsonPath('tipo_entrega', 'retiro');
    }
}
