{{--
    Lista de precios imprimible (botón «Generar catálogo» de Productos, ver ProductoController::catalogo). Es una página
    interna y autónoma: no usa el layout público ni el píxel de Meta. Se guarda como PDF desde el diálogo de impresión.

    Dos formatos con los mismos datos: «celular» (páginas angostas, una columna) y «a4» (tabla). Lo que cambia es el CSS
    (incluido el tamaño de página), cómo se listan los productos y los contactos del pie.
--}}
<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex, nofollow">
    {{-- El navegador usa el título como nombre sugerido del archivo al «Guardar como PDF». --}}
    <title>Lista de precios Chisperío {{ $fecha->format('d-m-Y') }}</title>

    @php
        // $1.250 / $1.250,50: sin decimales si el monto es entero.
        $monto = fn ($valor) => '$' . number_format((float) $valor, fmod((float) $valor, 1) == 0.0 ? 0 : 2, ',', '.');
        $esCelular = $formato === 'celular';
    @endphp

    <style>
        @import url('https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700;800;900&display=swap');

        * { box-sizing: border-box; }

        :root {
            --violeta: #6000ca;
            --violeta-oscuro: #2e0a5e;
            --violeta-claro: #f3eaff;
            --violeta-borde: #d9bfff;
            --fila: #f9fafb;
            --linea: #e5e7eb;
            --gris: #6b7280;
        }

        body {
            margin: 0;
            font-family: 'Montserrat', sans-serif;
            font-size: 11px;
            line-height: 1.4;
            color: #1c1b1b;
            background: #f3f4f6;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
        }

        .barra {
            position: sticky;
            top: 0;
            z-index: 10;
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            padding: 10px 20px;
            background: var(--violeta-oscuro);
            color: #fff;
            font-size: 13px;
        }

        .barra-acciones { display: flex; gap: 8px; }

        .barra button, .barra a {
            border: 0;
            border-radius: 8px;
            padding: 8px 16px;
            font-family: inherit;
            font-size: 13px;
            font-weight: 700;
            cursor: pointer;
            text-decoration: none;
        }

        .barra button { background: var(--violeta); color: #fff; }
        .barra a { background: rgba(255, 255, 255, .14); color: #fff; }
    </style>

    @include($esCelular ? 'admin.catalogo-estilos-celular' : 'admin.catalogo-estilos-a4')

    {{-- Va al final: le gana a las medidas en pantalla de cada formato. --}}
    <style>
        @media print {
            body { background: #fff; }
            .barra { display: none; }
            .hoja { width: auto; max-width: none; margin: 0; padding: 0; box-shadow: none; }
        }
    </style>
</head>
<body>
    <div class="barra">
        <span>Vista previa del catálogo · en el diálogo de impresión elegí <strong>«Guardar como PDF»</strong>.</span>
        <span class="barra-acciones">
            <a href="{{ route('productos.index') }}">Volver a Productos</a>
            <button type="button" id="imprimir">Imprimir / Guardar PDF</button>
        </span>
    </div>

    <main class="hoja">
        <header class="encabezado">
            <img id="logo" src="/images/logo-chisperio.png" alt="Chisperío">
            <div class="encabezado-texto">
                <h1>Lista de precios</h1>
                <p>Actualizada al {{ $fecha->format('d/m/Y') }}</p>
                @if ($mostrarLeyenda)
                    <p class="leyenda">Precios con {{ rtrim(rtrim(number_format(abs($ajuste), 2, ',', ''), '0'), ',') }}% de descuento sobre lista</p>
                @endif
                @if ($validoHasta)
                    <p class="vigencia">Válido hasta {{ $validoHasta->format('d/m/Y') }}</p>
                @endif
            </div>
        </header>

        @if ($cuotasMaximas > 1 || $envioGratisDesde)
            <div class="avisos">
                @if ($cuotasMaximas > 1)
                    <div class="aviso">
                        Hasta {{ $cuotasMaximas }} cuotas con tarjeta
                        @if ($cuotasConRecargo)
                            <small>Las cuotas pueden tener recargo según el plan elegido</small>
                        @endif
                    </div>
                @endif

                @if ($envioGratisDesde)
                    <div class="aviso">Envío gratis en compras desde {{ $monto($envioGratisDesde) }}</div>
                @endif
            </div>
        @endif

        @php $lista_de_productos = $esCelular ? 'admin.catalogo-tarjetas' : 'admin.catalogo-tabla'; @endphp

        @forelse ($secciones as $seccion)
            <section class="categoria">
                <h2>{{ $seccion['nombre'] }}</h2>

                @if ($seccion['productos'] !== [])
                    @include($lista_de_productos, ['lista' => $seccion['productos']])
                @endif

                @foreach ($seccion['subcategorias'] as $sub)
                    <h3>{{ $sub['nombre'] }}</h3>
                    @include($lista_de_productos, ['lista' => $sub['productos']])
                @endforeach
            </section>
        @empty
            <p class="vacio">No hay productos activos para mostrar en el catálogo.</p>
        @endforelse

        <footer class="pie">
            <p>
                Precios por unidad, en pesos argentinos. Los precios por cantidad se aplican a partir de las unidades indicadas
                en cada producto. Los precios pueden cambiar sin previo aviso.
            </p>
            @if ($sucursales !== [])
                @if ($esCelular)
                    @foreach ($sucursales as $sucursal)
                        <a class="boton-contacto" href="{{ $sucursal['enlace'] }}" target="_blank" rel="noopener">
                            <span>Escribinos por WhatsApp · {{ $sucursal['nombre'] }}</span>
                            <small>{{ $sucursal['whatsapp'] }}</small>
                        </a>
                    @endforeach
                @else
                    <p class="contactos">
                        Consultas por WhatsApp:
                        @foreach ($sucursales as $sucursal)
                            <span><a href="{{ $sucursal['enlace'] }}" target="_blank" rel="noopener">{{ $sucursal['nombre'] }}: {{ $sucursal['whatsapp'] }}</a></span>
                        @endforeach
                    </p>
                @endif
            @endif
        </footer>
    </main>

    <script>
        (function () {
            var logo = document.getElementById('logo');
            var logoListo = new Promise(function (resolver) {
                if (logo.complete) {
                    resolver();
                    return;
                }
                logo.addEventListener('load', resolver);
                logo.addEventListener('error', resolver);
            });

            // Se piden los pesos que usa la hoja: fonts.ready solo espera las fuentes que ya se estén cargando.
            var fuenteLista = Promise.all(['400', '500', '600', '700', '800'].map(function (peso) {
                return document.fonts.load(peso + ' 12px Montserrat');
            }))
                .catch(function () {}) // Sin la fuente se imprime igual, con sans-serif.
                .then(function () { return document.fonts.ready; });

            document.getElementById('imprimir').addEventListener('click', function () { window.print(); });

            // Abre el diálogo de impresión solo, para que «Generar catálogo» termine en el PDF sin un clic más.
            Promise.all([logoListo, fuenteLista]).then(function () { window.print(); });
        })();
    </script>
</body>
</html>
