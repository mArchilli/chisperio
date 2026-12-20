<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ProductoMedia extends Model
{
    protected $table = 'producto_media';

    protected $fillable = [
        'producto_id',
        'producto_variante_id',
        'tipo',
        'ruta',
        'orden',
        'is_principal',
    ];

    protected $casts = [
        'orden' => 'integer',
        'is_principal' => 'boolean',
    ];

    /**
     * Relación con Producto
     */
    public function producto(): BelongsTo
    {
        return $this->belongsTo(Producto::class);
    }

    /**
     * Variante de color a la que pertenece este medio (null = medio general,
     * se muestra sin importar el color elegido).
     */
    public function productoVariante(): BelongsTo
    {
        return $this->belongsTo(ProductoVariante::class);
    }

    /**
     * Verificar si es una imagen
     */
    public function esImagen(): bool
    {
        return $this->tipo === 'imagen';
    }

    /**
     * Verificar si es un video
     */
    public function esVideo(): bool
    {
        return $this->tipo === 'video';
    }

    /**
     * Medios con un archivo real: `ruta` no nula, no vacía y no solo espacios. Es la única
     * regla de "este medio existe" para decidir si algo "tiene video" (ver Producto::scopeConTieneVideo).
     */
    public function scopeConArchivo(Builder $query): Builder
    {
        return $query->whereNotNull('ruta')->whereRaw("TRIM(ruta) <> ''");
    }
}
