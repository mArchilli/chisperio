<?php

namespace App\Enums;

use App\Services\SucursalesService;

/**
 * Las sedes de atención. Los `value` son los ids fijos que guardan `pedidos.sucursal` y `users.sucursal` y los que usa el
 * frontend (el checkout manda ese id) — no cambiar esa correspondencia.
 *
 * Todo lo demás es configurable desde el admin («Sucursales») y vive en `SucursalesService`: el nombre, el WhatsApp, el código de
 * punto del Central, si está activa y qué provincias atiende. Acá solo quedan los atajos para pedírselo.
 */
enum Sucursal: string
{
    case BuenosAires = 'buenos-aires';
    case Cordoba = 'cordoba';

    /** El nombre configurado (el que el admin puede cambiar). */
    public function label(): string
    {
        return app(SucursalesService::class)->nombre($this);
    }

    /** El nombre de fábrica: solo es el respaldo si la sucursal no figura en la configuración. */
    public function nombrePorDefecto(): string
    {
        return match ($this) {
            self::BuenosAires => 'Buenos Aires',
            self::Cordoba => 'Córdoba',
        };
    }

    /**
     * La sucursal que atiende `$provincia` según la asignación configurada; sin provincia o sin coincidencia, la sucursal por
     * defecto. La comparación ignora mayúsculas, acentos y espacios de más, porque en el admin la provincia es texto libre.
     */
    public static function paraProvincia(?string $provincia): self
    {
        return app(SucursalesService::class)->paraProvincia($provincia);
    }
}
