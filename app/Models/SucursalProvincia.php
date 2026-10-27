<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Qué sucursal atiende una provincia del checkout (tabla `sucursal_provincias`): una fila por provincia. */
class SucursalProvincia extends Model
{
    protected $table = 'sucursal_provincias';

    protected $fillable = ['provincia', 'sucursal_id'];

    public function sucursal(): BelongsTo
    {
        return $this->belongsTo(SucursalDeAtencion::class, 'sucursal_id');
    }
}
