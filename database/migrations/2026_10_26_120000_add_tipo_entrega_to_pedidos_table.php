<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Checkout mínimo — cómo quiere recibir el pedido quien compra: `envio` (a sucursal de correo) o `retiro` (en la oficina
 * de Buenos Aires o de Córdoba). Solo una columna nueva y nullable (aditiva, sin backfill): los pedidos existentes quedan en
 * NULL y se tratan como envío. Al confirmar la venta sirve para preseleccionar la forma de envío y para saber qué datos pedir.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pedidos', function (Blueprint $table) {
            $table->string('tipo_entrega', 20)->nullable()->after('sucursal');
        });
    }

    public function down(): void
    {
        Schema::table('pedidos', function (Blueprint $table) {
            $table->dropColumn('tipo_entrega');
        });
    }
};
