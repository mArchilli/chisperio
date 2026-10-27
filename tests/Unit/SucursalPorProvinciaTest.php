<?php

namespace Tests\Unit;

use App\Enums\Sucursal;
use App\Services\SucursalesService;
use App\Support\Provincias;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * La regla provincia → sucursal. Los casos son LA REGLA ORIGINAL (las diez provincias de Córdoba y todas las demás de la lista del
 * checkout a Buenos Aires), que es con lo que la migración siembra la configuración: si alguien cambia los valores iniciales, el
 * reparto de un despliegue nuevo cambia y estos tests lo dicen. La asignación que edita el admin vive en la base y se prueba en
 * `SucursalesConfiguracionTest`.
 */
class SucursalPorProvinciaTest extends TestCase
{
    use RefreshDatabase;

    /** La regla original: centro + norte + Cuyo → Córdoba. */
    private const DE_CORDOBA = ['Córdoba', 'Santiago del Estero', 'Tucumán', 'Salta', 'Jujuy', 'Catamarca', 'La Rioja', 'San Juan', 'San Luis', 'Mendoza'];

    public function test_buenos_aires_va_a_buenos_aires(): void
    {
        $this->assertSame(Sucursal::BuenosAires, Sucursal::paraProvincia('Buenos Aires'));
        $this->assertSame(Sucursal::BuenosAires, Sucursal::paraProvincia('Ciudad Autónoma de Buenos Aires'));
    }

    public function test_cordoba_va_a_cordoba(): void
    {
        $this->assertSame(Sucursal::Cordoba, Sucursal::paraProvincia('Córdoba'));
    }

    #[DataProvider('todasLasProvincias')]
    public function test_cada_provincia_del_checkout_cae_donde_siempre_cayo(string $provincia): void
    {
        $this->assertSame(
            in_array($provincia, self::DE_CORDOBA, true) ? Sucursal::Cordoba : Sucursal::BuenosAires,
            Sucursal::paraProvincia($provincia)
        );
    }

    /** @return array<string, array{0: string}> */
    public static function todasLasProvincias(): array
    {
        return array_combine(Provincias::TODAS, array_map(fn ($p) => [$p], Provincias::TODAS));
    }

    public function test_las_otras_provincias_y_lo_que_no_se_reconoce_caen_en_buenos_aires(): void
    {
        foreach (['Santa Fe', 'Entre Ríos', 'Neuquén', 'Tierra del Fuego', 'Uruguay', 'xyz', '', '   ', null] as $provincia) {
            $this->assertSame(Sucursal::BuenosAires, Sucursal::paraProvincia($provincia), var_export($provincia, true));
        }
    }

    public function test_el_texto_libre_del_admin_se_reconoce_sin_importar_mayusculas_acentos_ni_espacios(): void
    {
        foreach (['CORDOBA', 'cordoba', ' Córdoba ', 'córdoba', 'Santiago  del Estero', 'tucuman'] as $provincia) {
            $this->assertSame(Sucursal::Cordoba, Sucursal::paraProvincia($provincia), $provincia);
        }
    }

    public function test_sin_las_tablas_rige_la_configuracion_de_respaldo_con_la_misma_regla(): void
    {
        \Illuminate\Support\Facades\Schema::drop('sucursal_cambios');
        \Illuminate\Support\Facades\Schema::drop('sucursal_provincias');
        \Illuminate\Support\Facades\Schema::drop('sucursales');
        app(SucursalesService::class)->olvidar();

        $this->assertSame('config', app(SucursalesService::class)->datos()['origen']);
        $this->assertSame(Sucursal::Cordoba, Sucursal::paraProvincia('Mendoza'));
        $this->assertSame(Sucursal::BuenosAires, Sucursal::paraProvincia('Santa Fe'));
        $this->assertSame('CBA', app(SucursalesService::class)->punto(Sucursal::Cordoba), 'El punto sale del entorno');
        $this->assertSame('5493516766208', app(SucursalesService::class)->whatsapp(Sucursal::Cordoba));
    }
}
