{{-- Parámetros inválidos al generar el catálogo: se abre en la pestaña nueva, con el motivo (ver ProductoController::catalogo). --}}
<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex, nofollow">
    <title>No se pudo generar el catálogo · Chisperío</title>
    <style>
        body { margin: 0; padding: 40px 16px; font-family: 'Montserrat', sans-serif; background: #f3f4f6; color: #1c1b1b; }
        main { max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #d9bfff; border-radius: 12px; background: #fff; }
        h1 { margin: 0 0 12px; font-size: 18px; color: #2e0a5e; }
        li { margin-bottom: 6px; font-size: 14px; }
        a { color: #6000ca; font-weight: 700; font-size: 14px; }
    </style>
</head>
<body>
    <main>
        <h1>No se pudo generar el catálogo</h1>
        <ul>
            @foreach ($errores as $error)
                <li>{{ $error }}</li>
            @endforeach
        </ul>
        <a href="{{ route('productos.index') }}">Volver a Productos</a>
    </main>
</body>
</html>
