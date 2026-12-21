{{-- Productos de una categoría o subcategoría en formato Celular (ver admin/catalogo.blade.php; usa su $monto). --}}
<div>
    @foreach ($lista as $producto)
        <article class="producto-tarjeta">
            <div class="producto-fila">
                <p class="producto-nombre">{{ $producto['titulo'] }}</p>
                <span class="precio">{{ $monto($producto['precio']) }}</span>
            </div>
            @if ($producto['escalas'] !== [])
                <ul class="escalas">
                    @foreach ($producto['escalas'] as $escala)
                        <li>{{ $escala['cantidad'] }}+ u.: <b>{{ $monto($escala['precio']) }}</b> c/u</li>
                    @endforeach
                </ul>
            @endif
        </article>
    @endforeach
</div>
