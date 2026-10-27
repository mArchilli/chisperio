<?php

namespace App\Rukoz;

use App\Models\Pedido;
use Closure;

/**
 * Los datos del cliente que el empaquetador necesita SÍ O SÍ para despachar con un transportista (Correo, Andreani, Vía Cargo):
 * DNI, localidad, código postal y teléfono. El checkout ya no los pide (salvo el teléfono): el vendedor los completa en la ficha
 * del pedido o en el modal «Confirmar venta», y un envío con transportista no se confirma sin ellos. Un retiro en oficina no pide
 * ninguno.
 *
 * Los nombres de campo son las columnas de `pedidos`.
 */
final class DatosDeEnvio
{
    /** @var array<string, string> columna => cómo se nombra en los avisos */
    public const REQUERIDOS = [
        'cliente_dni' => 'DNI',
        'cliente_ciudad' => 'localidad',
        'cliente_codigo_postal' => 'código postal',
        'cliente_telefono' => 'teléfono',
    ];

    /**
     * Reglas de validación de los datos del cliente que se pueden guardar desde el admin. Solo el nombre es obligatorio: lo que
     * falte para despachar lo exige el modal de confirmación, no el guardado.
     *
     * @return array<string, mixed>
     */
    public static function reglas(string $prefijo = ''): array
    {
        return [
            $prefijo.'cliente_nombre' => ($prefijo === '' ? 'required' : 'sometimes').'|string|min:2|max:255',
            $prefijo.'cliente_telefono' => ['nullable', 'string', 'max:50', function (string $atributo, mixed $valor, Closure $falla) {
                if ($valor !== null && $valor !== '' && strlen((string) preg_replace('/\D+/', '', (string) $valor)) < 8) {
                    $falla('Ingresá un teléfono con al menos 8 dígitos (con característica).');
                }
            }],
            $prefijo.'cliente_dni' => 'nullable|string|max:50',
            $prefijo.'cliente_provincia' => 'nullable|string|max:255',
            $prefijo.'cliente_ciudad' => 'nullable|string|max:255',
            $prefijo.'cliente_codigo_postal' => 'nullable|string|max:20',
        ];
    }

    /**
     * Qué datos de envío faltan (columna => nombre), mirando el pedido y, encima, lo que se está por guardar.
     *
     * @param  array<string, mixed>  $nuevos  valores a guardar (solo las claves que vienen pisan al pedido)
     * @return array<string, string>
     */
    public static function faltantes(Pedido $pedido, array $nuevos = []): array
    {
        $faltan = [];

        foreach (self::REQUERIDOS as $columna => $nombre) {
            $valor = array_key_exists($columna, $nuevos) ? $nuevos[$columna] : $pedido->{$columna};

            if (trim((string) $valor) === '') {
                $faltan[$columna] = $nombre;
            }
        }

        return $faltan;
    }
}
