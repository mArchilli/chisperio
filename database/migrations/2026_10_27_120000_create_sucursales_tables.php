<?php

use App\Support\Provincias;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Sucursales configurables desde el admin. Solo tablas nuevas (aditiva). Se siembran con lo que había fijo en el código
 * (`config/sucursales.php`: el reparto de provincias que estaba en `provincias-por-sucursal.json`, los números de WhatsApp de
 * `whatsapp.js` y los puntos de `integracion.puntos`), así que al desplegar nada cambia.
 *
 *  - sucursales            una fila por sede; `slug` es el id fijo (`buenos-aires`, `cordoba`) que ya usan pedidos y usuarios.
 *  - sucursal_provincias   cada provincia del checkout → exactamente una sucursal.
 *  - sucursal_cambios      quién y cuándo cambió la configuración (qué cambió, en `detalle`).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sucursales', function (Blueprint $table) {
            $table->id();
            $table->string('slug', 30)->unique();
            $table->string('nombre', 60);
            $table->string('whatsapp', 20);
            $table->string('punto', 20)->nullable();
            $table->boolean('activa')->default(true);
            $table->unsignedSmallInteger('orden')->default(0);
            $table->timestamps();
        });

        Schema::create('sucursal_provincias', function (Blueprint $table) {
            $table->id();
            $table->string('provincia', 60)->unique();
            $table->foreignId('sucursal_id')->constrained('sucursales')->restrictOnDelete();
            $table->timestamps();
        });

        Schema::create('sucursal_cambios', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('resumen', 500);
            $table->json('detalle')->nullable();
            $table->timestamp('created_at')->useCurrent();
        });

        $this->sembrar();
    }

    public function down(): void
    {
        Schema::dropIfExists('sucursal_cambios');
        Schema::dropIfExists('sucursal_provincias');
        Schema::dropIfExists('sucursales');
    }

    private function sembrar(): void
    {
        $ahora = now();
        $ids = [];

        foreach ((array) config('sucursales.sucursales') as $slug => $datos) {
            $punto = trim((string) ($datos['punto'] ?? ''));

            $ids[$slug] = DB::table('sucursales')->insertGetId([
                'slug' => $slug,
                'nombre' => $datos['nombre'],
                'whatsapp' => preg_replace('/\D+/', '', (string) $datos['whatsapp']),
                'punto' => $punto !== '' ? $punto : null,
                'activa' => true,
                'orden' => $datos['orden'] ?? 0,
                'created_at' => $ahora,
                'updated_at' => $ahora,
            ]);
        }

        $porDefecto = config('sucursales.por_defecto');
        $deCada = [];

        foreach ((array) config('sucursales.provincias_de') as $slug => $provincias) {
            foreach ($provincias as $provincia) {
                $deCada[Provincias::normalizar($provincia)] = $slug;
            }
        }

        foreach (Provincias::TODAS as $provincia) {
            DB::table('sucursal_provincias')->insert([
                'provincia' => $provincia,
                'sucursal_id' => $ids[$deCada[Provincias::normalizar($provincia)] ?? $porDefecto],
                'created_at' => $ahora,
                'updated_at' => $ahora,
            ]);
        }
    }
};
