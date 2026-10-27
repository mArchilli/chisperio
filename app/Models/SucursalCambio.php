<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Registro de quién y cuándo cambió la configuración de sucursales (tabla `sucursal_cambios`). Solo se inserta: `resumen` es el
 * texto legible y `detalle` el antes/después. No lleva datos de clientes.
 */
class SucursalCambio extends Model
{
    public const UPDATED_AT = null;

    protected $table = 'sucursal_cambios';

    protected $fillable = ['user_id', 'resumen', 'detalle'];

    protected $casts = ['detalle' => 'array', 'created_at' => 'datetime'];

    public function usuario(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }
}
