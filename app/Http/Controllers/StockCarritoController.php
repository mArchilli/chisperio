<?php

namespace App\Http\Controllers;

use App\Models\Combo;
use App\Models\Producto;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Cuánto hay disponible HOY de cada línea del carrito, para que la web ajuste cantidades y avise antes del checkout.
 *
 * Lee solo las columnas locales de stock (`productos.stock`, `producto_variantes.stock`): con INTEGRACION_STOCK son el espejo del
 * stock que publica el Central, así que no hay ninguna llamada HTTP al Central. Es un dato orientativo: el chequeo que manda sigue
 * siendo el del checkout (StockService / reserva en el Central).
 *
 * Cada línea vuelve como `{key, disponible}` con la `key` que mandó el cliente (su lineKey; una lista y no un mapa por clave, porque
 * la clave de un producto simple es su id y PHP trata las claves numéricas como índices y las renumera). `disponible` es un entero (0 = agotado, también si el producto,
 * la variante o el combo ya no existen o están inactivos) o `null` = sin límite (stock ilimitado o «a pedido»). Una línea de producto
 * sin variante elegida cuyo producto tiene variantes activas no se informa: no hay un número que dar.
 */
class StockCarritoController extends Controller
{
    public function __invoke(Request $request): JsonResponse
    {
        $datos = $request->validate([
            'items' => ['nullable', 'array', 'max:60'],
            'items.*.key' => ['required', 'string', 'max:500'],
            'items.*.producto_id' => ['required', 'integer'],
            'items.*.variante_id' => ['nullable', 'integer'],
            'combos' => ['nullable', 'array', 'max:30'],
            'combos.*.key' => ['required', 'string', 'max:500'],
            'combos.*.combo_id' => ['required', 'integer'],
            'combos.*.selecciones' => ['nullable', 'array', 'max:50'],
            'combos.*.selecciones.*.combo_producto_id' => ['required', 'integer'],
            'combos.*.selecciones.*.variante_id' => ['nullable', 'integer'],
        ]);

        return response()->json(['lineas' => array_merge(
            $this->deProductos($datos['items'] ?? []),
            $this->deCombos($datos['combos'] ?? []),
        )]);
    }

    /**
     * @param  list<array{key: string, producto_id: int, variante_id?: int|null}>  $items
     * @return list<array{key: string, disponible: int|null}>
     */
    private function deProductos(array $items): array
    {
        $productos = Producto::with('variantes')->whereIn('id', array_column($items, 'producto_id'))->get()->keyBy('id');
        $lineas = [];

        foreach ($items as $item) {
            $producto = $productos->get($item['producto_id']);

            if ($producto === null || ! $producto->is_active) {
                $lineas[] = ['key' => $item['key'], 'disponible' => 0];

                continue;
            }

            $varianteId = $item['variante_id'] ?? null;

            if ($varianteId !== null) {
                $variante = $producto->variantes->firstWhere('id', $varianteId);
                $lineas[] = ['key' => $item['key'], 'disponible' => $variante === null || ! $variante->is_active ? 0 : $this->tope($variante->stock)];

                continue;
            }

            // Un producto con variantes activas se compra eligiendo una: sin ella no hay un número que informar.
            if ($producto->variantes->contains(fn ($variante) => $variante->is_active)) {
                continue;
            }

            $lineas[] = ['key' => $item['key'], 'disponible' => $this->tope($producto->stock)];
        }

        return $lineas;
    }

    /**
     * @param  list<array{key: string, combo_id: int, selecciones?: list<array{combo_producto_id: int, variante_id?: int|null}>}>  $combos
     * @return list<array{key: string, disponible: int|null}>
     */
    private function deCombos(array $combos): array
    {
        $registros = Combo::with(['items.producto.variantesActivas', 'items.productoVariante'])
            ->whereIn('id', array_column($combos, 'combo_id'))
            ->get()
            ->keyBy('id');
        $lineas = [];

        foreach ($combos as $linea) {
            $combo = $registros->get($linea['combo_id']);

            if ($combo === null || ! $combo->is_active) {
                $lineas[] = ['key' => $linea['key'], 'disponible' => 0];

                continue;
            }

            $seleccion = collect($linea['selecciones'] ?? [])
                ->mapWithKeys(fn ($s) => [(int) $s['combo_producto_id'] => isset($s['variante_id']) ? (int) $s['variante_id'] : null])
                ->all();

            $lineas[] = ['key' => $linea['key'], 'disponible' => $combo->stockDisponible($seleccion)];
        }

        return $lineas;
    }

    /** `null` (ilimitado / a pedido) queda como está; un número nunca baja de 0. */
    private function tope(?int $stock): ?int
    {
        return $stock === null ? null : max(0, $stock);
    }
}
