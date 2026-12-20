<?php

namespace App\Support;

use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Único lugar del back que sabe en qué zona horaria "vive" el negocio.
 *
 * Lo guardado en la base está en `config('app.timezone')` (UTC) y NO se convierte: las
 * fechas se interpretan y se muestran en `config('app.display_timezone')`
 * (America/Argentina/Buenos_Aires). Un "día" del panel es un día argentino: de 00:00 a
 * 23:59:59 hora de Buenos Aires, que en UTC cae entre las 03:00 de ese día y las 02:59 del
 * siguiente. Por eso los filtros por día/mes no pueden usar `DATE(created_at)` ni
 * `whereDate()` directo sobre lo guardado.
 *
 * Contraparte en el front: resources/js/lib/fecha.js.
 */
class ZonaHoraria
{
    public static function nombre(): string
    {
        return config('app.display_timezone');
    }

    /** "Ahora", expresado en hora argentina. */
    public static function ahora(): Carbon
    {
        return Carbon::now(self::nombre());
    }

    /** Un instante cualquiera (de la base, de now(), etc.) expresado en hora argentina. */
    public static function aLocal(CarbonInterface $fecha): Carbon
    {
        return Carbon::instance($fecha)->timezone(self::nombre());
    }

    /**
     * Un día calendario ("YYYY-MM-DD" o una fecha ya en hora argentina) como [inicio, fin]
     * de ESE día argentino, ya convertidos a la zona de la base para usarlos directo en
     * un whereBetween().
     *
     * @return array{0: Carbon, 1: Carbon}
     */
    public static function rangoDelDia(string|CarbonInterface $dia): array
    {
        $local = self::enZonaLocal($dia);

        return self::aZonaDeBase($local->copy()->startOfDay(), $local->copy()->endOfDay());
    }

    /**
     * El mes calendario argentino que contiene a $dia, como [inicio, fin] en la zona de la base.
     *
     * @return array{0: Carbon, 1: Carbon}
     */
    public static function rangoDelMes(string|CarbonInterface $dia): array
    {
        $local = self::enZonaLocal($dia);

        return self::aZonaDeBase($local->copy()->startOfMonth(), $local->copy()->endOfMonth());
    }

    /**
     * Interpreta $dia como fecha argentina: un string "YYYY-MM-DD" es ese día en hora
     * argentina (no en UTC); un Carbon se convierte a hora argentina.
     */
    public static function enZonaLocal(string|CarbonInterface $dia): Carbon
    {
        return is_string($dia)
            ? Carbon::parse($dia, self::nombre())
            : self::aLocal($dia);
    }

    /**
     * Segundos que hay que SUMAR a un valor guardado (en la zona de la base) para obtener la hora argentina, medidos en el
     * instante `$referencia`. Con la base en UTC es -10800 (-03:00); con la base ya en America/Argentina/Buenos_Aires es 0.
     * Argentina no tiene horario de verano, así que un solo desfase sirve para todo el mes; por eso se pide la referencia
     * (el comienzo del mes) y no se asume un -3 fijo.
     */
    public static function desfaseSegundos(CarbonInterface $referencia): int
    {
        $instante = Carbon::instance($referencia)->utc();

        $local = $instante->copy()->timezone(self::nombre())->offset;
        $base = $instante->copy()->timezone(config('app.timezone'))->offset;

        return (int) ($local - $base);
    }

    /**
     * Expresión SQL que devuelve el DÍA ARGENTINO ("YYYY-MM-DD") de una columna o expresión de fecha guardada en la zona de
     * la base, para poder hacer `GROUP BY` en la base de datos. Aplica el desfase de `desfaseSegundos()` y no usa
     * CONVERT_TZ, que necesita las tablas de zonas horarias de MySQL (a veces ausentes en el hosting).
     * `$expresion` es SQL propio del código, nunca un valor que venga del usuario.
     */
    public static function sqlDiaLocal(string $expresion, CarbonInterface $referencia): string
    {
        $desfase = self::desfaseSegundos($referencia);

        return DB::connection()->getDriverName() === 'sqlite'
            ? "date({$expresion}, '{$desfase} seconds')"
            : "DATE(DATE_ADD({$expresion}, INTERVAL {$desfase} SECOND))";
    }

    /**
     * @return array{0: Carbon, 1: Carbon}
     */
    private static function aZonaDeBase(Carbon $inicio, Carbon $fin): array
    {
        $base = config('app.timezone');

        // Laravel formatea un Carbon en su propia zona al armar la consulta, así que hay
        // que llevarlo a la zona en la que se guardó la columna antes de usarlo.
        return [$inicio->timezone($base), $fin->timezone($base)];
    }
}
