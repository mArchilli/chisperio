<?php

namespace App\Services;

use App\Enums\Sucursal;
use App\Models\SucursalCambio;
use App\Models\SucursalDeAtencion;
use App\Models\SucursalProvincia;
use App\Models\User;
use App\Support\Provincias;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * La configuración de sucursales: nombre, WhatsApp, punto del Central, si está activa y qué provincias atiende. Es la ÚNICA fuente
 * que usan el checkout (sucursal sugerida y WhatsApp destino), el mensaje de WhatsApp, el `punto` que viaja al Central, la
 * reasignación al cambiar la provincia de un pedido y los selectores del admin.
 *
 * Se lee de las tablas `sucursales` y `sucursal_provincias` y queda en caché hasta que el admin guarda (`guardar` la invalida). Si
 * las tablas no existen o están vacías, rige `config/sucursales.php` (que también es lo que las siembra): así un despliegue sin
 * migrar, o una base sin la configuración, se comporta como antes de que fuera configurable.
 *
 * Qué NO cambia: las sucursales son las de `App\Enums\Sucursal` (su `value` es el id que guardan `pedidos.sucursal` y
 * `users.sucursal`). Un pedido ya creado conserva su sucursal aunque después se reasigne la provincia: la asignación rige para los
 * pedidos nuevos.
 */
class SucursalesService
{
    public const CLAVE_CACHE = 'sucursales:configuracion';

    /** @var array{origen: string, sucursales: array<string, array<string, mixed>>, provincias: array<string, string>}|null */
    private ?array $memo = null;

    // ------------------------------------------------------------------------------------------------------------------
    // Lectura
    // ------------------------------------------------------------------------------------------------------------------

    /**
     * @return array{origen: string, sucursales: array<string, array{id: int|null, slug: string, nombre: string, whatsapp: string, punto: string|null, activa: bool, orden: int}>, provincias: array<string, string>}
     */
    public function datos(): array
    {
        if ($this->memo !== null) {
            return $this->memo;
        }

        $guardado = Cache::get(self::CLAVE_CACHE);

        if (is_array($guardado)) {
            return $this->memo = $guardado;
        }

        $datos = $this->desdeLaBase() ?? $this->desdeLaConfiguracion();

        // El respaldo no se cachea: apenas existan las tablas con datos, se prefieren.
        if ($datos['origen'] === 'tabla') {
            Cache::forever(self::CLAVE_CACHE, $datos);
        }

        return $this->memo = $datos;
    }

    /** Todas, activas o no, en el orden configurado. @return list<array<string, mixed>> */
    public function todas(): array
    {
        return array_values($this->datos()['sucursales']);
    }

    /** @return list<array<string, mixed>> */
    public function activas(): array
    {
        return array_values(array_filter($this->todas(), fn (array $s) => $s['activa']));
    }

    /** @return list<string> */
    public function slugsActivos(): array
    {
        return array_column($this->activas(), 'slug');
    }

    /** @return array<string, mixed>|null */
    public function sucursal(Sucursal|string|null $sucursal): ?array
    {
        $slug = $sucursal instanceof Sucursal ? $sucursal->value : (string) $sucursal;

        return $this->datos()['sucursales'][$slug] ?? null;
    }

    public function nombre(Sucursal $sucursal): string
    {
        return $this->sucursal($sucursal)['nombre'] ?? $sucursal->nombrePorDefecto();
    }

    /** El WhatsApp (formato internacional sin `+`). */
    public function whatsapp(Sucursal $sucursal): ?string
    {
        return $this->sucursal($sucursal)['whatsapp'] ?? null;
    }

    /**
     * El código de punto del Central de la sucursal; `null` si no tiene (no se manda `punto` y rige el predeterminado del Central).
     * Una sucursal que no está en la configuración cae en las variables de entorno (`integracion.puntos`).
     */
    public function punto(Sucursal $sucursal): ?string
    {
        $fila = $this->sucursal($sucursal);
        $codigo = $fila !== null ? (string) ($fila['punto'] ?? '') : (string) config('integracion.puntos.'.$sucursal->value);

        return trim($codigo) === '' ? null : trim($codigo);
    }

    /**
     * La sucursal que atiende `$provincia`. Se compara sin mayúsculas, acentos ni espacios de más, porque en el admin la
     * provincia es texto libre. Sin provincia o sin coincidencia, la sucursal por defecto.
     */
    public function paraProvincia(?string $provincia): Sucursal
    {
        $buscada = Provincias::normalizar($provincia);

        if ($buscada !== '') {
            foreach ($this->datos()['provincias'] as $nombre => $slug) {
                if (Provincias::normalizar($nombre) === $buscada) {
                    return Sucursal::tryFrom($slug) ?? $this->porDefecto();
                }
            }
        }

        return $this->porDefecto();
    }

    /** La que atiende lo que no se reconoce: la configurada si está activa; si no, la primera activa. */
    public function porDefecto(): Sucursal
    {
        $configurada = (string) config('sucursales.por_defecto');
        $activas = $this->slugsActivos();
        $slug = in_array($configurada, $activas, true) ? $configurada : ($activas[0] ?? $configurada);

        return Sucursal::tryFrom($slug) ?? Sucursal::BuenosAires;
    }

    /** Cada provincia del checkout con su sucursal, en el orden del checkout. @return list<array{nombre: string, sucursal: string}> */
    public function asignacion(): array
    {
        $asignadas = $this->datos()['provincias'];

        return array_map(
            fn (string $provincia) => ['nombre' => $provincia, 'sucursal' => $asignadas[$provincia] ?? $this->porDefecto()->value],
            Provincias::TODAS
        );
    }

    /**
     * Lo que comparte Inertia con todas las páginas: las sucursales (con su WhatsApp ya formateado), la asignación de provincias y
     * la sucursal por defecto.
     *
     * @return array{sucursales: list<array<string, mixed>>, provincias: list<array{nombre: string, sucursal: string}>, porDefecto: string}
     */
    public function paraElFrontend(): array
    {
        return [
            'sucursales' => array_map(fn (array $s) => [
                'id' => $s['slug'],
                'nombre' => $s['nombre'],
                'numero' => $s['whatsapp'],
                'telefonoLegible' => self::telefonoLegible($s['whatsapp']),
                'activa' => $s['activa'],
            ], $this->todas()),
            'provincias' => $this->asignacion(),
            'porDefecto' => $this->porDefecto()->value,
        ];
    }

    /** «5493516766208» → «+54 9 351 676-6208» (celulares argentinos; otros números, «+» y los dígitos). */
    public static function telefonoLegible(string $numero): string
    {
        if (preg_match('/^549(\d{10})$/', $numero, $m)) {
            $resto = $m[1];
            $area = str_starts_with($resto, '11') ? 2 : 3;
            $local = substr($resto, $area);

            return '+54 9 '.substr($resto, 0, $area).' '.substr($local, 0, -4).'-'.substr($local, -4);
        }

        return '+'.$numero;
    }

    // ------------------------------------------------------------------------------------------------------------------
    // Escritura
    // ------------------------------------------------------------------------------------------------------------------

    /**
     * Guarda la configuración (ya validada por el controlador), deja el registro de quién y cuándo la cambió, e invalida la
     * caché. Una sola transacción: o se aplica todo o nada. Sin diferencias no escribe nada.
     *
     * @param  list<array{id: int, nombre: string, whatsapp: string, punto: string|null, activa: bool}>  $sucursales
     * @param  array<string, string>  $provincias  provincia → slug de la sucursal
     * @return int cantidad de cambios aplicados (0 = no había nada que guardar)
     */
    public function guardar(array $sucursales, array $provincias, ?User $quien): int
    {
        $detalle = ['sucursales' => [], 'provincias' => []];
        $lineas = [];

        DB::transaction(function () use ($sucursales, $provincias, &$detalle, &$lineas) {
            $filas = SucursalDeAtencion::query()->lockForUpdate()->get()->keyBy('id');

            foreach ($sucursales as $nuevo) {
                $fila = $filas->get($nuevo['id']);
                $cambios = [];

                foreach (['nombre' => 'nombre', 'whatsapp' => 'WhatsApp', 'punto' => 'punto', 'activa' => 'activa'] as $campo => $etiqueta) {
                    $antes = $fila->{$campo};
                    $despues = $nuevo[$campo];

                    if ($campo === 'punto') {
                        $despues = trim((string) $despues) === '' ? null : trim((string) $despues);
                    }

                    if ($antes !== $despues) {
                        $cambios[$campo] = [$antes, $despues];
                        $lineas[] = $campo === 'activa'
                            ? $fila->nombre.': '.($despues ? 'activada' : 'desactivada')
                            : $fila->nombre.": {$etiqueta} ".($antes ?? '—').' → '.($despues ?? '—');
                    }

                    $fila->{$campo} = $despues;
                }

                if ($cambios !== []) {
                    $fila->save();
                    $detalle['sucursales'][$fila->slug] = $cambios;
                }
            }

            $asignadas = SucursalProvincia::query()->lockForUpdate()->get()->keyBy('provincia');
            $movidas = [];

            foreach ($provincias as $provincia => $slug) {
                $destino = $filas->firstWhere('slug', $slug);
                $fila = $asignadas->get($provincia);

                if ($fila === null) {
                    SucursalProvincia::create(['provincia' => $provincia, 'sucursal_id' => $destino->id]);
                    $detalle['provincias'][$provincia] = [null, $slug];
                    $movidas[$destino->nombre][] = $provincia;

                    continue;
                }

                if ((int) $fila->sucursal_id !== (int) $destino->id) {
                    $detalle['provincias'][$provincia] = [$filas->get($fila->sucursal_id)?->slug, $slug];
                    $movidas[$destino->nombre][] = $provincia;
                    $fila->update(['sucursal_id' => $destino->id]);
                }
            }

            foreach ($movidas as $nombre => $lista) {
                $lineas[] = 'Provincias a '.$nombre.': '.implode(', ', $lista);
            }
        });

        $cantidad = count($detalle['sucursales']) + count($detalle['provincias']);

        if ($cantidad > 0) {
            SucursalCambio::create([
                'user_id' => $quien?->id,
                'resumen' => Str::limit(implode(' · ', $lineas), 490),
                'detalle' => $detalle,
            ]);
        }

        $this->olvidar();

        return $cantidad;
    }

    /** Invalida la caché: lo que se lea después sale de la base. */
    public function olvidar(): void
    {
        Cache::forget(self::CLAVE_CACHE);
        $this->memo = null;
    }

    // ------------------------------------------------------------------------------------------------------------------
    // Orígenes
    // ------------------------------------------------------------------------------------------------------------------

    /** @return array{origen: string, sucursales: array<string, array<string, mixed>>, provincias: array<string, string>}|null `null` si no hay tablas o están vacías */
    private function desdeLaBase(): ?array
    {
        try {
            $filas = SucursalDeAtencion::query()->orderBy('orden')->orderBy('id')->get();

            if ($filas->isEmpty()) {
                return null;
            }

            $porId = $filas->keyBy('id');
            $provincias = SucursalProvincia::query()->get()
                ->mapWithKeys(fn (SucursalProvincia $p) => [$p->provincia => $porId->get($p->sucursal_id)?->slug])
                ->filter()
                ->all();
        } catch (QueryException) {
            return null;
        }

        return [
            'origen' => 'tabla',
            'sucursales' => $filas->mapWithKeys(fn (SucursalDeAtencion $s) => [$s->slug => [
                'id' => $s->id,
                'slug' => $s->slug,
                'nombre' => $s->nombre,
                'whatsapp' => $s->whatsapp,
                'punto' => $s->punto,
                'activa' => (bool) $s->activa,
                'orden' => (int) $s->orden,
            ]])->all(),
            'provincias' => $provincias,
        ];
    }

    /** @return array{origen: string, sucursales: array<string, array<string, mixed>>, provincias: array<string, string>} */
    private function desdeLaConfiguracion(): array
    {
        $sucursales = [];

        foreach ((array) config('sucursales.sucursales') as $slug => $datos) {
            $punto = trim((string) ($datos['punto'] ?? ''));

            $sucursales[$slug] = [
                'id' => null,
                'slug' => $slug,
                'nombre' => $datos['nombre'],
                'whatsapp' => preg_replace('/\D+/', '', (string) $datos['whatsapp']),
                'punto' => $punto !== '' ? $punto : null,
                'activa' => true,
                'orden' => (int) ($datos['orden'] ?? 0),
            ];
        }

        $deCada = [];

        foreach ((array) config('sucursales.provincias_de') as $slug => $lista) {
            foreach ($lista as $provincia) {
                $deCada[Provincias::normalizar($provincia)] = $slug;
            }
        }

        $provincias = [];

        foreach (Provincias::TODAS as $provincia) {
            $provincias[$provincia] = $deCada[Provincias::normalizar($provincia)] ?? (string) config('sucursales.por_defecto');
        }

        return ['origen' => 'config', 'sucursales' => $sucursales, 'provincias' => $provincias];
    }
}
