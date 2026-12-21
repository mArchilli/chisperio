<?php

namespace App\Services;

use App\Models\Categoria;
use App\Models\ConfiguracionEnvio;
use App\Models\EscalaPrecio;
use App\Models\PlanPagoTarjeta;
use App\Models\Producto;
use App\Models\Subcategoria;
use App\Models\SucursalDeAtencion;
use Illuminate\Support\Collection;

/**
 * Arma lo que muestra el catálogo imprimible (lista de precios) del admin. Solo lee: el ajuste porcentual se aplica sobre
 * lo que se muestra y nunca se guarda ni llega a la web o al checkout.
 *
 * Los precios son los de lista (`productos.precio` y sus escalas): sin ofertas, adicionales de variante ni add-ons.
 */
class CatalogoPreciosService
{
    /**
     * ÚNICA función de cálculo del catálogo: precio × (1 + ajuste/100), redondeado al peso entero (half up).
     *
     * Se opera en enteros (centavos y centésimos de punto porcentual) para que los medios pesos no dependan del error de
     * los flotantes.
     *
     * @param  float|string  $precio  precio de lista, con hasta 2 decimales
     * @param  float  $ajuste  porcentaje con signo (-20 = 20% de descuento), con hasta 2 decimales y mayor a -100
     */
    public static function precioAjustado(float|string $precio, float $ajuste): int
    {
        $centavos = (int) round((float) $precio * 100);
        $factor = 10000 + (int) round($ajuste * 100);

        return intdiv($centavos * $factor + 500000, 1000000);
    }

    /**
     * La cantidad de consultas no depende de la cantidad de productos ni de categorías: todo se trae de una vez y se
     * agrupa acá.
     *
     * @return array{secciones: list<array<string, mixed>>, cuotasMaximas: int, cuotasConRecargo: bool, envioGratisDesde: float|null, sucursales: list<array{nombre: string, whatsapp: string, enlace: string}>}
     */
    public function datos(float $ajuste = 0): array
    {
        $planes = PlanPagoTarjeta::activos()->get();
        // Sin ConfiguracionEnvio::obtener(): crea la fila si falta, y generar el catálogo no escribe en la base.
        $envioDesde = (float) ConfiguracionEnvio::query()->whereKey(1)->value('monto_minimo');

        return [
            'secciones' => $this->secciones($ajuste),
            'cuotasMaximas' => (int) $planes->max('cuotas'),
            'cuotasConRecargo' => $planes->contains(fn (PlanPagoTarjeta $plan) => (float) $plan->recargo_porcentaje > 0),
            'envioGratisDesde' => $envioDesde > 0 ? $envioDesde : null,
            'sucursales' => $this->sucursales(),
        ];
    }

    /**
     * Una sección por categoría (en el orden de la tienda), con los productos sin subcategoría de esa categoría primero y
     * después un grupo por subcategoría. Un producto se repite en cada categoría y subcategoría que tenga. Mandan las
     * categorías del producto: una subcategoría de una categoría que no tiene marcada se ignora. Sin categorías va a
     * «Otros productos».
     *
     * @return list<array{nombre: string, productos: list<array<string, mixed>>, subcategorias: list<array{nombre: string, productos: list<array<string, mixed>>}>}>
     */
    private function secciones(float $ajuste): array
    {
        // A → Z como la tienda, pero sin mandar al final los sin stock: el catálogo no muestra stock.
        $productos = Producto::query()
            ->where('is_active', true)
            ->with(['categorias', 'subcategorias', 'escalasPrecio'])
            ->orderByRaw('LOWER(titulo)')
            ->orderBy('id')
            ->get();

        $categorias = Categoria::query()
            ->with(['subcategorias' => fn ($q) => $q->orderBy('id')])
            ->orderBy('id')
            ->get();

        $filas = fn (Collection $lista) => $lista->map(fn (Producto $producto) => $this->fila($producto, $ajuste))->values()->all();

        $secciones = [];

        foreach ($categorias as $categoria) {
            $enCategoria = $productos->filter(fn (Producto $p) => $p->categorias->contains('id', $categoria->id));

            if ($enCategoria->isEmpty()) {
                continue;
            }

            $sinSubcategoria = $enCategoria->reject(
                fn (Producto $p) => $p->subcategorias->contains('categoria_id', $categoria->id)
            );

            $subcategorias = $categoria->subcategorias
                ->map(fn (Subcategoria $sub) => [
                    'nombre' => $sub->nombre,
                    'productos' => $filas($enCategoria->filter(fn (Producto $p) => $p->subcategorias->contains('id', $sub->id))),
                ])
                ->filter(fn (array $sub) => $sub['productos'] !== [])
                ->values()
                ->all();

            $secciones[] = [
                'nombre' => $categoria->nombre,
                'productos' => $filas($sinSubcategoria),
                'subcategorias' => $subcategorias,
            ];
        }

        $otros = $productos->filter(fn (Producto $p) => $p->categorias->isEmpty());

        if ($otros->isNotEmpty()) {
            $secciones[] = ['nombre' => 'Otros productos', 'productos' => $filas($otros), 'subcategorias' => []];
        }

        return $secciones;
    }

    /** @return array{titulo: string, precio: int, escalas: list<array{cantidad: int, precio: int}>} */
    private function fila(Producto $producto, float $ajuste): array
    {
        return [
            'titulo' => $producto->titulo,
            'precio' => self::precioAjustado($producto->precio, $ajuste),
            'escalas' => $producto->escalasPrecio->map(fn (EscalaPrecio $escala) => [
                'cantidad' => $escala->cantidad_minima,
                'precio' => self::precioAjustado($escala->precio_unitario, $ajuste),
            ])->values()->all(),
        ];
    }

    /**
     * Las sucursales activas, leídas SIEMPRE de la tabla (sin el respaldo de config de SucursalesService): con la tabla
     * vacía el catálogo no muestra ningún número antes que mostrar uno fijo.
     *
     * @return list<array{nombre: string, whatsapp: string, enlace: string}>
     */
    private function sucursales(): array
    {
        return SucursalDeAtencion::query()
            ->where('activa', true)
            ->orderBy('orden')
            ->orderBy('id')
            ->get()
            ->map(function (SucursalDeAtencion $sucursal) {
                // wa.me solo acepta dígitos.
                $numero = preg_replace('/\D+/', '', $sucursal->whatsapp);

                return [
                    'nombre' => $sucursal->nombre,
                    'whatsapp' => SucursalesService::telefonoLegible($numero),
                    'enlace' => "https://wa.me/{$numero}",
                ];
            })
            ->all();
    }
}
