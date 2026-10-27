<?php

namespace App\Http\Controllers;

use App\Models\SucursalCambio;
use App\Models\SucursalDeAtencion;
use App\Rukoz\ReferenciasDelCentral;
use App\Services\SucursalesService;
use App\Support\Provincias;
use Closure;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Pantalla «Sucursales» (solo admin, por el middleware `role:admin` de la ruta): nombre, WhatsApp, punto del Sistema Central y si
 * está activa cada sucursal, y la grilla provincia → sucursal. Se guarda todo junto: cada una de las 24 provincias tiene que
 * quedar asignada a exactamente una sucursal ACTIVA. Cada guardado deja registro de quién y cuándo (`sucursal_cambios`).
 */
class SucursalController extends Controller
{
    public function index(SucursalesService $sucursales): Response
    {
        $datos = $sucursales->datos();

        return Inertia::render('Admin/Sucursales/Index', [
            // Sin las tablas (migración sin correr) se muestra lo que rige hoy pero no se puede guardar.
            'sinConfigurar' => $datos['origen'] !== 'tabla',
            'filas' => array_map(fn (array $s) => [
                'id' => $s['id'],
                'slug' => $s['slug'],
                'nombre' => $s['nombre'],
                'whatsapp' => $s['whatsapp'],
                'punto' => $s['punto'],
                'activa' => $s['activa'],
            ], $sucursales->todas()),
            'asignacion' => $sucursales->asignacion(),
            'cambios' => SucursalCambio::query()->with('usuario:id,name')->latest('id')->limit(15)->get()
                ->map(fn (SucursalCambio $c) => [
                    'id' => $c->id,
                    'quien' => $c->usuario?->name ?? 'Usuario eliminado',
                    'cuando' => $c->created_at?->toIso8601String(),
                    'resumen' => $c->resumen,
                ])->all(),
        ]);
    }

    public function update(Request $request, SucursalesService $servicio): RedirectResponse
    {
        $existentes = SucursalDeAtencion::query()->orderBy('orden')->orderBy('id')->get();

        if ($existentes->isEmpty()) {
            throw ValidationException::withMessages(['sucursales' => 'La configuración de sucursales todavía no está en la base: corré las migraciones y volvé a intentar.']);
        }

        // El WhatsApp se acepta como lo escriba el admin («+54 9 11 2793-0349») y se guarda solo con dígitos.
        $request->merge(['sucursales' => collect($request->input('sucursales', []))->map(function ($s) {
            if (is_array($s) && isset($s['whatsapp']) && is_string($s['whatsapp'])) {
                $s['whatsapp'] = preg_replace('/\D+/', '', $s['whatsapp']);
            }

            return $s;
        })->all()]);

        $validated = $request->validate([
            'sucursales' => ['required', 'array', 'size:'.$existentes->count()],
            'sucursales.*.id' => ['required', 'integer', 'distinct', Rule::in($existentes->pluck('id')->all())],
            'sucursales.*.nombre' => ['required', 'string', 'min:2', 'max:60'],
            'sucursales.*.whatsapp' => ['required', 'regex:/^\d{10,15}$/', function (string $atributo, mixed $valor, Closure $falla) {
                // Un número argentino va con el 54 y, si es celular, el 9: 54 + 10 dígitos (+ el 9) = 12 o 13.
                if (str_starts_with((string) $valor, '54') && ! in_array(strlen((string) $valor), [12, 13], true)) {
                    $falla('El WhatsApp argentino lleva 54, el código de área y el número (celular: 549…). Ej.: 5491127930349.');
                }
            }],
            'sucursales.*.punto' => ['nullable', 'string', 'max:20', 'regex:/^[A-Za-z0-9_-]+$/'],
            'sucursales.*.activa' => ['required', 'boolean'],
            'provincias' => ['required', 'array'],
            'provincias.*' => ['required', 'string'],
        ], [
            'sucursales.*.nombre.required' => 'Poné el nombre de la sucursal.',
            'sucursales.*.nombre.min' => 'El nombre tiene que tener al menos 2 letras.',
            'sucursales.*.whatsapp.required' => 'Cargá el WhatsApp de la sucursal.',
            'sucursales.*.whatsapp.regex' => 'El WhatsApp tiene que ser un número con código de país, solo dígitos (10 a 15). Ej.: 5491127930349.',
            'sucursales.*.punto.regex' => 'El punto solo admite letras, números, guion y guion bajo (el código del Sistema Central, ej.: BA).',
            'sucursales.*.punto.max' => 'El punto admite hasta 20 caracteres.',
            'provincias.*.required' => 'Cada provincia necesita una sucursal.',
        ]);

        $porId = $existentes->keyBy('id');
        $sucursales = collect($validated['sucursales'])->map(fn (array $s) => [
            'id' => (int) $s['id'],
            'nombre' => trim($s['nombre']),
            'whatsapp' => $s['whatsapp'],
            'punto' => isset($s['punto']) && trim($s['punto']) !== '' ? trim($s['punto']) : null,
            'activa' => (bool) $s['activa'],
        ])->all();

        $this->validarAsignacion($sucursales, $validated['provincias'], $porId);
        $this->validarPuntosContraElCentral($sucursales);

        $cambios = $servicio->guardar($sucursales, $validated['provincias'], $request->user());

        return redirect()
            ->route('sucursales.index')
            ->with('success', $cambios > 0 ? 'Sucursales guardadas.' : 'No había cambios para guardar.');
    }

    /**
     * Las 24 provincias del checkout, ni una más ni una menos, cada una con una sucursal ACTIVA; y al menos una sucursal activa.
     *
     * @param  list<array<string, mixed>>  $sucursales
     * @param  array<string, string>  $provincias
     * @param  \Illuminate\Support\Collection<int, SucursalDeAtencion>  $porId
     */
    private function validarAsignacion(array $sucursales, array $provincias, $porId): void
    {
        $errores = [];
        $activas = collect($sucursales)->where('activa', true)->map(fn (array $s) => $porId->get($s['id'])->slug)->values()->all();

        if ($activas === []) {
            $errores['sucursales'] = 'Tiene que quedar al menos una sucursal activa.';
        }

        foreach (Provincias::TODAS as $provincia) {
            $slug = $provincias[$provincia] ?? null;

            if ($slug === null || $slug === '') {
                $errores["provincias.{$provincia}"] = "Asigná una sucursal a {$provincia}.";
            } elseif (! in_array($slug, $activas, true)) {
                $errores["provincias.{$provincia}"] = "{$provincia} tiene que atenderla una sucursal activa.";
            }
        }

        if (array_diff(array_keys($provincias), Provincias::TODAS) !== []) {
            $errores['provincias'] = 'Hay provincias que no existen en el checkout.';
        }

        if ($errores !== []) {
            throw ValidationException::withMessages($errores);
        }
    }

    /**
     * Si el Sistema Central está conectado y se pudo leer su lista de puntos, el código de cada sucursal activa tiene que ser uno
     * de ellos: con un código que el Central no tiene, TODOS los pedidos de esa sucursal fallarían (PUNTO_DESCONOCIDO). Si el
     * Central no está conectado o no contesta, no se puede comprobar y se guarda.
     *
     * @param  list<array<string, mixed>>  $sucursales
     */
    private function validarPuntosContraElCentral(array $sucursales): void
    {
        if (! config('rukoz.habilitada')) {
            return;
        }

        $referencias = ReferenciasDelCentral::obtener();
        $codigos = array_column($referencias['puntos'] ?? [], 'codigo');

        if ($referencias['origen'] !== 'central' || $codigos === []) {
            return;
        }

        $errores = [];

        foreach ($sucursales as $indice => $sucursal) {
            if ($sucursal['activa'] && $sucursal['punto'] !== null && ! in_array($sucursal['punto'], $codigos, true)) {
                $errores["sucursales.{$indice}.punto"] = 'El Sistema Central no tiene un punto «'.$sucursal['punto'].'». Los que tiene: '.implode(', ', $codigos).'.';
            }
        }

        if ($errores !== []) {
            throw ValidationException::withMessages($errores);
        }
    }
}
