<?php

namespace Tests\Feature;

use App\Enums\Sucursal;
use App\Enums\TipoEntrega;
use App\Models\Pedido;
use App\Models\Producto;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Checkout mínimo: «Envío / Retiro en oficina». Envío pide nombre, teléfono y provincia; retiro, nombre, teléfono y la oficina
 * (la sucursal). DNI, ciudad, código postal y email ya no los pide la tienda pero el servidor los sigue aceptando (opcionales).
 */
class CheckoutMinimoTest extends TestCase
{
    use RefreshDatabase;

    private function payload(array $extra = []): array
    {
        $producto = Producto::factory()->create(['precio' => 1000, 'stock' => 50]);

        return [
            'cliente_nombre' => 'Ana Pérez',
            'cliente_telefono' => '11 5555-1234',
            'items' => [['producto_id' => $producto->id, 'cantidad' => 2]],
            ...$extra,
        ];
    }

    // ------------------------------------------------------------------------------------------------------------------
    // Envío
    // ------------------------------------------------------------------------------------------------------------------

    public function test_un_envio_se_guarda_con_su_tipo_y_la_sucursal_sale_de_la_provincia(): void
    {
        $id = $this->postJson('/checkout', $this->payload(['tipo_entrega' => 'envio', 'cliente_provincia' => 'Mendoza']))
            ->assertCreated()->json('id');

        $pedido = Pedido::findOrFail($id);
        $this->assertSame(TipoEntrega::Envio, $pedido->tipo_entrega);
        $this->assertFalse($pedido->esRetiro());
        $this->assertSame('Mendoza', $pedido->cliente_provincia);
        $this->assertSame(Sucursal::Cordoba, $pedido->sucursal, 'Mendoza lo atiende Córdoba');
        $this->assertNull($pedido->cliente_dni);
        $this->assertNull($pedido->cliente_ciudad);
        $this->assertNull($pedido->cliente_codigo_postal);
        $this->assertNull($pedido->cliente_email);
    }

    public function test_en_un_envio_el_cliente_no_elige_la_sucursal_la_define_la_provincia(): void
    {
        $id = $this->postJson('/checkout', $this->payload(['tipo_entrega' => 'envio', 'cliente_provincia' => 'Mendoza', 'sucursal' => 'buenos-aires']))
            ->assertCreated()->json('id');

        $this->assertSame(Sucursal::Cordoba, Pedido::findOrFail($id)->sucursal, 'Mendoza la atiende Córdoba: lo que mande el cliente se ignora');
    }

    public function test_sin_tipo_de_entrega_es_un_envio_como_antes(): void
    {
        $id = $this->postJson('/checkout', $this->payload(['cliente_provincia' => 'Córdoba']))->assertCreated()->json('id');

        $this->assertSame(TipoEntrega::Envio, Pedido::findOrFail($id)->tipo_entrega);
    }

    public function test_los_campos_de_antes_siguen_aceptandose_como_opcionales(): void
    {
        $id = $this->postJson('/checkout', $this->payload([
            'tipo_entrega' => 'envio', 'cliente_provincia' => 'Salta', 'cliente_dni' => '30111222',
            'cliente_ciudad' => 'Salta Capital', 'cliente_codigo_postal' => '4400', 'cliente_email' => 'ana@example.com',
        ]))->assertCreated()->json('id');

        $pedido = Pedido::findOrFail($id);
        $this->assertSame('30111222', $pedido->cliente_dni);
        $this->assertSame('Salta Capital', $pedido->cliente_ciudad);
        $this->assertSame('4400', $pedido->cliente_codigo_postal);
        $this->assertSame('ana@example.com', $pedido->cliente_email);
    }

    public function test_un_envio_exige_provincia(): void
    {
        $this->postJson('/checkout', $this->payload(['tipo_entrega' => 'envio']))
            ->assertStatus(422)->assertJsonValidationErrors(['cliente_provincia']);

        $this->assertSame(0, Pedido::count());
    }

    // ------------------------------------------------------------------------------------------------------------------
    // Retiro en oficina
    // ------------------------------------------------------------------------------------------------------------------

    public function test_un_retiro_se_guarda_sin_provincia_y_con_la_oficina_como_sucursal(): void
    {
        $id = $this->postJson('/checkout', $this->payload(['tipo_entrega' => 'retiro', 'sucursal' => 'cordoba']))
            ->assertCreated()->json('id');

        $pedido = Pedido::findOrFail($id);
        $this->assertSame(TipoEntrega::Retiro, $pedido->tipo_entrega);
        $this->assertTrue($pedido->esRetiro());
        $this->assertSame(Sucursal::Cordoba, $pedido->sucursal);
        $this->assertNull($pedido->cliente_provincia);
    }

    public function test_un_retiro_exige_la_oficina(): void
    {
        $this->postJson('/checkout', $this->payload(['tipo_entrega' => 'retiro']))
            ->assertStatus(422)->assertJsonValidationErrors(['sucursal']);

        $this->assertSame(0, Pedido::count());
    }

    public function test_un_retiro_no_exige_provincia_y_si_llega_se_descarta(): void
    {
        // La oficina manda: una provincia que llegara de más no cambia la sucursal ni se guarda.
        $id = $this->postJson('/checkout', $this->payload(['tipo_entrega' => 'retiro', 'sucursal' => 'buenos-aires', 'cliente_provincia' => 'Mendoza']))
            ->assertCreated()->json('id');

        $pedido = Pedido::findOrFail($id);
        $this->assertSame(Sucursal::BuenosAires, $pedido->sucursal);
        $this->assertNull($pedido->cliente_provincia);
    }

    // ------------------------------------------------------------------------------------------------------------------
    // Validaciones comunes
    // ------------------------------------------------------------------------------------------------------------------

    public function test_el_nombre_y_el_telefono_son_obligatorios_en_los_dos_tipos(): void
    {
        foreach ([['tipo_entrega' => 'envio', 'cliente_provincia' => 'Salta'], ['tipo_entrega' => 'retiro', 'sucursal' => 'cordoba']] as $tipo) {
            $sinNombre = $this->payload($tipo);
            unset($sinNombre['cliente_nombre']);
            $this->postJson('/checkout', $sinNombre)->assertStatus(422)->assertJsonValidationErrors(['cliente_nombre']);

            $sinTelefono = $this->payload($tipo);
            unset($sinTelefono['cliente_telefono']);
            $this->postJson('/checkout', $sinTelefono)->assertStatus(422)->assertJsonValidationErrors(['cliente_telefono']);
        }

        $this->assertSame(0, Pedido::count());
    }

    public function test_el_telefono_necesita_al_menos_8_digitos(): void
    {
        $this->postJson('/checkout', $this->payload(['tipo_entrega' => 'retiro', 'sucursal' => 'cordoba', 'cliente_telefono' => '555-123']))
            ->assertStatus(422)->assertJsonValidationErrors(['cliente_telefono']);

        $this->postJson('/checkout', $this->payload(['tipo_entrega' => 'retiro', 'sucursal' => 'cordoba', 'cliente_telefono' => '+54 9 11 5555-1234']))
            ->assertCreated();
    }

    public function test_un_tipo_de_entrega_desconocido_se_rechaza(): void
    {
        $this->postJson('/checkout', $this->payload(['tipo_entrega' => 'domicilio', 'cliente_provincia' => 'Salta']))
            ->assertStatus(422)->assertJsonValidationErrors(['tipo_entrega']);
    }
}
