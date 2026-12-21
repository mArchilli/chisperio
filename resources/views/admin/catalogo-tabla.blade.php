{{-- Tabla de productos de una categoría o subcategoría del catálogo (ver admin/catalogo.blade.php; usa su $monto). --}}
<table>
    <thead>
        <tr>
            <th>Producto</th>
            <th class="num col-precio">Precio x unidad</th>
            <th class="col-escalas">Precio por cantidad</th>
        </tr>
    </thead>
    <tbody>
        @foreach ($lista as $producto)
            <tr>
                <td class="producto">{{ $producto['titulo'] }}</td>
                <td class="num precio">{{ $monto($producto['precio']) }}</td>
                <td class="escalas">
                    @forelse ($producto['escalas'] as $escala)
                        <span>{{ $escala['cantidad'] }}+ u.: <b>{{ $monto($escala['precio']) }}</b> c/u</span>
                    @empty
                        <span class="sin-escalas">—</span>
                    @endforelse
                </td>
            </tr>
        @endforeach
    </tbody>
</table>
