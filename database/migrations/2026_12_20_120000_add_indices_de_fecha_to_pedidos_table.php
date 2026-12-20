<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Índices para las métricas mensuales y el filtro por mes del listado de pedidos: filtran por rango sobre `created_at` y
 * `despachado_at`, que no tenían índice (`estado`, `sucursal` y `confirmado_at` ya lo tienen).
 *
 * Aditiva e idempotente: solo agrega índices (no toca datos ni columnas) y cada uno se crea solo si todavía no existe,
 * así que se puede volver a correr sin error. En MySQL (InnoDB) crear un índice es una operación en línea y la tabla es chica.
 */
return new class extends Migration
{
    public function up(): void
    {
        foreach (['created_at', 'despachado_at'] as $columna) {
            if (! Schema::hasIndex('pedidos', [$columna])) {
                Schema::table('pedidos', function (Blueprint $table) use ($columna) {
                    $table->index($columna);
                });
            }
        }
    }

    public function down(): void
    {
        foreach (['created_at', 'despachado_at'] as $columna) {
            if (Schema::hasIndex('pedidos', [$columna])) {
                Schema::table('pedidos', function (Blueprint $table) use ($columna) {
                    $table->dropIndex([$columna]);
                });
            }
        }
    }
};
