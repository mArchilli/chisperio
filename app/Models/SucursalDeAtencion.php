<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Una sede (tabla `sucursales`). El `slug` es el id fijo que ya usan `pedidos.sucursal` y `users.sucursal`
 * (`App\Enums\Sucursal`); el resto —nombre, WhatsApp, punto del Central, activa— lo edita el admin. Se lee siempre a través de
 * `App\Services\SucursalesService` (con caché), no directamente.
 */
class SucursalDeAtencion extends Model
{
    protected $table = 'sucursales';

    protected $fillable = ['slug', 'nombre', 'whatsapp', 'punto', 'activa', 'orden'];

    protected $casts = ['activa' => 'boolean', 'orden' => 'integer'];

    public function provincias(): HasMany
    {
        return $this->hasMany(SucursalProvincia::class, 'sucursal_id');
    }
}
