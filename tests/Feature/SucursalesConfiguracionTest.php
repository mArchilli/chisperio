<?php

namespace Tests\Feature;

use App\Enums\Sucursal;
use App\Models\SucursalCambio;
use App\Models\SucursalDeAtencion;
use App\Models\SucursalProvincia;
use App\Models\User;
use App\Services\SucursalesService;
use App\Support\Provincias;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia;
use Tests\Support\CentralDePrueba;
use Tests\TestCase;

/**
 * Pantalla «Sucursales» (solo admin): permisos, datos iniciales iguales a lo que había fijo en el código, validaciones (formato del
 * WhatsApp y del punto, las 24 provincias asignadas a una sucursal ACTIVA), registro de quién cambió qué e invalidación de la caché.
 */
class SucursalesConfiguracionTest extends TestCase
{
    use RefreshDatabase;

    private function admin(): User
    {
        return User::factory()->create();
    }

    private function vendedor(Sucursal $sucursal = Sucursal::BuenosAires): User
    {
        return User::factory()->vendedor()->create(['sucursal' => $sucursal]);
    }

    /** Lo que mandaría el formulario si no se tocara nada, con los cambios de `$cambios` encima. */
    private function formulario(array $sucursales = [], array $provincias = []): array
    {
        app(SucursalesService::class)->olvidar();
        $servicio = app(SucursalesService::class);

        $filas = array_map(fn (array $s) => [
            'id' => $s['id'], 'nombre' => $s['nombre'], 'whatsapp' => $s['whatsapp'], 'punto' => $s['punto'] ?? '', 'activa' => $s['activa'],
            ...($sucursales[$s['slug']] ?? []),
        ], $servicio->todas());

        $asignadas = [];

        foreach ($servicio->asignacion() as $p) {
            $asignadas[$p['nombre']] = $p['sucursal'];
        }

        return ['sucursales' => $filas, 'provincias' => [...$asignadas, ...$provincias]];
    }

    private function guardar(array $formulario, ?User $usuario = null)
    {
        return $this->actingAs($usuario ?? $this->admin())->put(route('sucursales.update'), $formulario);
    }

    // ------------------------------------------------------------------------------------------------------------------
    // Permisos
    // ------------------------------------------------------------------------------------------------------------------

    public function test_el_vendedor_recibe_403_en_la_pantalla_y_al_guardar(): void
    {
        $vendedor = $this->vendedor();

        $this->actingAs($vendedor)->get(route('sucursales.index'))->assertForbidden();
        $this->actingAs($vendedor)->put(route('sucursales.update'), $this->formulario())->assertForbidden();
    }

    public function test_quien_no_inicio_sesion_va_al_login_y_no_puede_guardar(): void
    {
        // El cliente de la tienda no tiene cuenta: para él la ruta no existe como pantalla, lo manda al login.
        $this->get(route('sucursales.index'))->assertRedirect(route('login'));
        $this->put(route('sucursales.update'), $this->formulario())->assertRedirect(route('login'));
    }

    public function test_un_vendedor_no_cambia_nada_aunque_mande_un_formulario_valido(): void
    {
        $antes = SucursalDeAtencion::pluck('whatsapp', 'slug')->all();

        $this->actingAs($this->vendedor())->put(route('sucursales.update'), $this->formulario(['cordoba' => ['whatsapp' => '5493515550000']]));

        $this->assertSame($antes, SucursalDeAtencion::pluck('whatsapp', 'slug')->all());
        $this->assertSame(0, SucursalCambio::count());
    }

    public function test_el_admin_ve_la_pantalla_con_las_dos_sucursales_y_las_24_provincias(): void
    {
        $this->actingAs($this->admin())->get(route('sucursales.index'))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('Admin/Sucursales/Index')
                ->where('sinConfigurar', false)
                ->has('filas', 2)
                ->has('asignacion', 24)
                ->has('cambios', 0));
    }

    // ------------------------------------------------------------------------------------------------------------------
    // Datos iniciales: nada cambia al desplegar
    // ------------------------------------------------------------------------------------------------------------------

    public function test_la_migracion_siembra_lo_que_habia_fijo_en_el_codigo(): void
    {
        $servicio = app(SucursalesService::class);

        $this->assertSame('tabla', $servicio->datos()['origen']);
        $this->assertSame('Buenos Aires', $servicio->nombre(Sucursal::BuenosAires));
        $this->assertSame('Córdoba', $servicio->nombre(Sucursal::Cordoba));
        $this->assertSame('5491127930349', $servicio->whatsapp(Sucursal::BuenosAires));
        $this->assertSame('5493516766208', $servicio->whatsapp(Sucursal::Cordoba));
        $this->assertSame('BA', $servicio->punto(Sucursal::BuenosAires));
        $this->assertSame('CBA', $servicio->punto(Sucursal::Cordoba));

        // Las 24 provincias, cada una con una sola sucursal: las diez de siempre a Córdoba, el resto a Buenos Aires.
        $deCordoba = ['Córdoba', 'Santiago del Estero', 'Tucumán', 'Salta', 'Jujuy', 'Catamarca', 'La Rioja', 'San Juan', 'San Luis', 'Mendoza'];
        $this->assertSame(24, SucursalProvincia::count());

        foreach (Provincias::TODAS as $provincia) {
            $this->assertSame(
                in_array($provincia, $deCordoba, true) ? Sucursal::Cordoba : Sucursal::BuenosAires,
                $servicio->paraProvincia($provincia),
                $provincia
            );
        }
    }

    public function test_el_whatsapp_se_formatea_legible(): void
    {
        $this->assertSame('+54 9 11 2793-0349', SucursalesService::telefonoLegible('5491127930349'));
        $this->assertSame('+54 9 351 676-6208', SucursalesService::telefonoLegible('5493516766208'));
        $this->assertSame('+598991234567', SucursalesService::telefonoLegible('598991234567'));
    }

    // ------------------------------------------------------------------------------------------------------------------
    // Guardar
    // ------------------------------------------------------------------------------------------------------------------

    public function test_guardar_cambia_los_datos_deja_el_registro_e_invalida_la_cache(): void
    {
        $admin = $this->admin();
        $servicio = app(SucursalesService::class);
        $this->assertSame('5493516766208', $servicio->whatsapp(Sucursal::Cordoba)); // queda en caché

        $this->guardar($this->formulario(['cordoba' => ['nombre' => 'Córdoba Capital', 'whatsapp' => '+54 9 351 555-0000', 'punto' => 'CBA']]), $admin)
            ->assertRedirect(route('sucursales.index'))
            ->assertSessionHasNoErrors()
            ->assertSessionHas('success', 'Sucursales guardadas.');

        $fila = SucursalDeAtencion::where('slug', 'cordoba')->firstOrFail();
        $this->assertSame('Córdoba Capital', $fila->nombre);
        $this->assertSame('5493515550000', $fila->whatsapp, 'Se guarda solo con dígitos');

        // La caché se invalidó: lo que se lee ahora es lo nuevo (el mismo singleton y el almacén de caché).
        $this->assertSame('5493515550000', $servicio->whatsapp(Sucursal::Cordoba));
        $this->assertSame('Córdoba Capital', Sucursal::Cordoba->label());

        $cambio = SucursalCambio::firstOrFail();
        $this->assertSame($admin->id, $cambio->user_id);
        $this->assertNotNull($cambio->created_at);
        $this->assertStringContainsString('Córdoba', $cambio->resumen);
        $this->assertStringContainsString('WhatsApp', $cambio->resumen);
        $this->assertSame(['5493516766208', '5493515550000'], $cambio->detalle['sucursales']['cordoba']['whatsapp']);
    }

    public function test_el_log_dice_quien_y_cuando_y_la_pantalla_lo_lista(): void
    {
        $admin = $this->admin();
        $this->guardar($this->formulario([], ['Mendoza' => 'buenos-aires', 'San Juan' => 'buenos-aires']), $admin)->assertSessionHasNoErrors();

        $this->actingAs($admin)->get(route('sucursales.index'))
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->has('cambios', 1)
                ->where('cambios.0.quien', $admin->name)
                ->where('cambios.0.resumen', fn (string $r) => str_contains($r, 'Mendoza') && str_contains($r, 'San Juan') && str_contains($r, 'Buenos Aires')));
    }

    public function test_guardar_sin_cambios_no_escribe_nada_ni_deja_registro(): void
    {
        $this->guardar($this->formulario())->assertSessionHas('success', 'No había cambios para guardar.');

        $this->assertSame(0, SucursalCambio::count());
    }

    public function test_reasignar_provincias_cambia_la_sucursal_que_las_atiende(): void
    {
        $this->assertSame(Sucursal::Cordoba, Sucursal::paraProvincia('Mendoza'));

        $this->guardar($this->formulario([], ['Mendoza' => 'buenos-aires']))->assertSessionHasNoErrors();

        $this->assertSame(Sucursal::BuenosAires, Sucursal::paraProvincia('Mendoza'));
        $this->assertSame(Sucursal::Cordoba, Sucursal::paraProvincia('Salta'), 'Las demás no se tocan');
        $this->assertSame(24, SucursalProvincia::count());
    }

    public function test_una_sucursal_se_puede_desactivar_si_antes_se_reasignan_sus_provincias(): void
    {
        $todasABuenosAires = array_fill_keys(Provincias::TODAS, 'buenos-aires');

        $this->guardar($this->formulario(['cordoba' => ['activa' => false]], $todasABuenosAires))->assertSessionHasNoErrors();

        $this->assertSame(['buenos-aires'], app(SucursalesService::class)->slugsActivos());
        $this->assertSame(Sucursal::BuenosAires, Sucursal::paraProvincia('Córdoba'));
    }

    // ------------------------------------------------------------------------------------------------------------------
    // Validaciones
    // ------------------------------------------------------------------------------------------------------------------

    public function test_el_whatsapp_tiene_que_tener_un_formato_valido(): void
    {
        foreach (['abc', '12345', '1234567890123456', '54911279', '5491127930349999'] as $invalido) {
            $this->guardar($this->formulario(['cordoba' => ['whatsapp' => $invalido]]))
                ->assertSessionHasErrors('sucursales.1.whatsapp');
        }

        $this->assertSame('5493516766208', SucursalDeAtencion::where('slug', 'cordoba')->value('whatsapp'));
    }

    public function test_un_whatsapp_con_formato_de_persona_se_acepta(): void
    {
        $this->guardar($this->formulario(['buenos-aires' => ['whatsapp' => '+54 9 11 2793-0000']]))->assertSessionHasNoErrors();

        $this->assertSame('5491127930000', SucursalDeAtencion::where('slug', 'buenos-aires')->value('whatsapp'));
    }

    public function test_el_nombre_es_obligatorio_y_el_punto_solo_admite_un_codigo(): void
    {
        $this->guardar($this->formulario(['buenos-aires' => ['nombre' => ' ']]))->assertSessionHasErrors('sucursales.0.nombre');
        $this->guardar($this->formulario(['buenos-aires' => ['punto' => 'B A!']]))->assertSessionHasErrors('sucursales.0.punto');
        $this->guardar($this->formulario(['buenos-aires' => ['punto' => str_repeat('A', 21)]]))->assertSessionHasErrors('sucursales.0.punto');

        $this->assertSame('Buenos Aires', SucursalDeAtencion::where('slug', 'buenos-aires')->value('nombre'));
    }

    public function test_el_punto_puede_quedar_vacio(): void
    {
        $this->guardar($this->formulario(['cordoba' => ['punto' => '']]))->assertSessionHasNoErrors();

        $this->assertNull(SucursalDeAtencion::where('slug', 'cordoba')->value('punto'));
        $this->assertNull(app(SucursalesService::class)->punto(Sucursal::Cordoba), 'Sin código no se manda punto');
    }

    public function test_cada_provincia_tiene_que_quedar_asignada(): void
    {
        $formulario = $this->formulario();
        unset($formulario['provincias']['Salta']);

        $this->guardar($formulario)->assertSessionHasErrors('provincias.Salta');

        $formulario['provincias']['Salta'] = '';
        $this->guardar($formulario)->assertSessionHasErrors();

        $this->assertSame(Sucursal::Cordoba, Sucursal::paraProvincia('Salta'));
    }

    public function test_no_se_aceptan_provincias_que_no_existen_ni_sucursales_que_no_existen(): void
    {
        $this->guardar($this->formulario([], ['Atlantida' => 'cordoba']))->assertSessionHasErrors('provincias');
        $this->guardar($this->formulario([], ['Salta' => 'rosario']))->assertSessionHasErrors('provincias.Salta');
    }

    public function test_no_se_puede_asignar_una_provincia_a_una_sucursal_inactiva(): void
    {
        $this->guardar($this->formulario(['cordoba' => ['activa' => false]]))
            ->assertSessionHasErrors('provincias.Salta'); // Salta sigue en Córdoba, que quedó inactiva

        $this->assertTrue((bool) SucursalDeAtencion::where('slug', 'cordoba')->value('activa'));
    }

    public function test_tiene_que_quedar_al_menos_una_sucursal_activa(): void
    {
        $this->guardar($this->formulario(['buenos-aires' => ['activa' => false], 'cordoba' => ['activa' => false]]))
            ->assertSessionHasErrors('sucursales');
    }

    public function test_el_punto_tiene_que_existir_en_el_central_cuando_se_puede_comprobar(): void
    {
        CentralDePrueba::instalar();
        config(['integracion.confirmacion' => true]);

        $this->guardar($this->formulario(['cordoba' => ['punto' => 'NQN']]))->assertSessionHasErrors('sucursales.1.punto');
        $this->assertSame('CBA', SucursalDeAtencion::where('slug', 'cordoba')->value('punto'));

        $this->guardar($this->formulario(['cordoba' => ['punto' => 'BA']]))->assertSessionHasNoErrors();
    }

    public function test_sin_central_conectado_se_guarda_el_punto_sin_comprobarlo(): void
    {
        config(['rukoz.habilitada' => false]);

        $this->guardar($this->formulario(['cordoba' => ['punto' => 'NQN']]))->assertSessionHasNoErrors();

        $this->assertSame('NQN', SucursalDeAtencion::where('slug', 'cordoba')->value('punto'));
    }

    // ------------------------------------------------------------------------------------------------------------------
    // Lo que ve la tienda
    // ------------------------------------------------------------------------------------------------------------------

    public function test_la_tienda_recibe_la_configuracion_en_la_prop_compartida(): void
    {
        $this->get('/checkout')->assertOk()->assertInertia(fn (AssertableInertia $page) => $page
            ->has('sucursalesConfig.sucursales', 2)
            ->where('sucursalesConfig.sucursales.0.id', 'buenos-aires')
            ->where('sucursalesConfig.sucursales.0.numero', '5491127930349')
            ->where('sucursalesConfig.sucursales.0.telefonoLegible', '+54 9 11 2793-0349')
            ->where('sucursalesConfig.sucursales.1.numero', '5493516766208')
            ->has('sucursalesConfig.provincias', 24)
            ->where('sucursalesConfig.porDefecto', 'buenos-aires'));
    }

    public function test_si_se_reasigna_una_provincia_la_tienda_lo_ve_enseguida(): void
    {
        $this->guardar($this->formulario(['cordoba' => ['whatsapp' => '5493515559999']], ['Mendoza' => 'buenos-aires']))->assertSessionHasNoErrors();

        // Otra sesión (el cliente, sin iniciar sesión).
        $this->app['auth']->forgetGuards();

        $this->get('/checkout')->assertInertia(fn (AssertableInertia $page) => $page
            ->where('sucursalesConfig.sucursales.1.numero', '5493515559999')
            ->where('sucursalesConfig.provincias', fn ($provincias) => collect($provincias)->firstWhere('nombre', 'Mendoza')['sucursal'] === 'buenos-aires'));
    }
}
