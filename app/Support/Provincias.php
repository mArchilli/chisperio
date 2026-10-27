<?php

namespace App\Support;

use Illuminate\Support\Str;

/**
 * Las 24 jurisdicciones que ofrece el checkout, tal cual se escriben ahí. Cada una tiene que estar asignada a exactamente una
 * sucursal (ver `SucursalesService`); el texto libre que carga el admin se compara normalizado (`normalizar`).
 */
final class Provincias
{
    /** @var list<string> */
    public const TODAS = [
        'Buenos Aires',
        'Ciudad Autónoma de Buenos Aires',
        'Catamarca',
        'Chaco',
        'Chubut',
        'Córdoba',
        'Corrientes',
        'Entre Ríos',
        'Formosa',
        'Jujuy',
        'La Pampa',
        'La Rioja',
        'Mendoza',
        'Misiones',
        'Neuquén',
        'Río Negro',
        'Salta',
        'San Juan',
        'San Luis',
        'Santa Cruz',
        'Santa Fe',
        'Santiago del Estero',
        'Tierra del Fuego',
        'Tucumán',
    ];

    /** Sin mayúsculas, acentos ni espacios de más: «  CORDOBA » y «Córdoba» son la misma. */
    public static function normalizar(?string $provincia): string
    {
        return Str::lower(Str::ascii(trim((string) preg_replace('/\s+/u', ' ', (string) $provincia))));
    }
}
