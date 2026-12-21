<?php

use App\Http\Controllers\AddonController;
use App\Http\Controllers\CategoriaController;
use App\Http\Controllers\CodigoDescuentoController;
use App\Http\Controllers\ComboController;
use App\Http\Controllers\ConfiguracionEnvioController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\DocumentoController;
use App\Http\Controllers\MetricasController;
use App\Http\Controllers\OfertaController;
use App\Http\Controllers\PedidoConfirmacionController;
use App\Http\Controllers\PedidoController;
use App\Http\Controllers\PlanPagoTarjetaController;
use App\Http\Controllers\PrecioController;
use App\Http\Controllers\ProductoController;
use App\Http\Controllers\ProfileController;
use App\Http\Controllers\ResenaController;
use App\Http\Controllers\SubcategoriaController;
use App\Http\Controllers\SucursalController;
use App\Http\Controllers\TiendaController;
use App\Http\Controllers\UsuarioController;
use Illuminate\Support\Facades\Route;
use Inertia\Inertia;

// Redirects 301 de las URLs indexadas del WordPress anterior — ver el archivo para
// el detalle. Van primero para que no puedan quedar sombreados por otra ruta.
require __DIR__.'/legacy_redirects.php';

Route::get('/tienda', [TiendaController::class, 'index'])->name('tienda.index');
Route::get('/pirotecnia', [TiendaController::class, 'index'])->name('pirotecnia.index');
Route::get('/tienda/combos/{combo}', [TiendaController::class, 'showCombo'])->name('combos.show');
Route::get('/tienda/{producto}', [TiendaController::class, 'show'])->name('tienda.show');

Route::get('/contacto', function () {
    return Inertia::render('Contacto', [
        'canLogin' => Route::has('login'),
    ]);
})->name('contacto.index');

Route::get('/carrito/sugerencias', [TiendaController::class, 'sugerenciasCarrito'])->name('carrito.sugerencias');

Route::get('/carrito', function () {
    return Inertia::render('Carrito', [
        'canLogin' => Route::has('login'),
    ]);
})->name('carrito.index');

Route::get('/checkout', function () {
    return Inertia::render('Checkout', [
        'canLogin' => Route::has('login'),
    ]);
})->name('checkout.index');

Route::post('/checkout', [PedidoController::class, 'store'])->middleware('throttle:checkout')->name('checkout.store');

Route::get('/confirmacion-pedido', function () {
    return Inertia::render('ConfirmacionPedido', [
        'canLogin' => Route::has('login'),
    ]);
})->name('confirmacion.index');

Route::get('/', function () {
    // withCount igual que TiendaController::index: OutstandingProducts.jsx tiene el
    // mismo botón de "Agregar" rápido que Tienda.jsx, así que necesita el mismo dato
    // para mandar al cliente a la ficha en vez de agregar sin color un producto que
    // tiene variantes activas.
    $productosDestacados = \App\Models\Producto::with(['imagenPrincipal', 'ofertaVigente', 'categorias', 'escalasPrecio'])
        ->withCount('variantesActivas')
        ->conTieneVideo()
        ->where('is_active', true)
        ->where('is_featured', true)
        ->conStock()
        ->latest('updated_at')
        ->latest('id')
        ->get()
        ->each(fn ($producto) => $producto->setAttribute('tiene_variantes', $producto->variantes_activas_count > 0));

    $productosPirotecnia = \App\Models\Producto::with(['imagenPrincipal', 'ofertaVigente', 'categorias', 'escalasPrecio'])
        ->withCount('variantesActivas')
        ->conTieneVideo()
        ->where('is_active', true)
        ->whereHas('categorias', fn ($q) => $q->dePirotecnia())
        ->conStock()
        ->orderBy('precio')
        ->orderBy('id')
        ->get()
        ->each(fn ($producto) => $producto->setAttribute('tiene_variantes', $producto->variantes_activas_count > 0));

    $categorias = \App\Models\Categoria::with('subcategorias')->get();

    // Reseñas visibles, de la más nueva a la más vieja (se gestionan desde admin/resenas).
    $resenas = \App\Models\Resena::activas()
        ->recientesPrimero()
        ->get(['id', 'nombre', 'meta', 'texto', 'puntuacion', 'fecha', 'color_avatar']);

    return Inertia::render('Welcome', [
        'canLogin' => Route::has('login'),
        'productosDestacados' => $productosDestacados,
        'productosPirotecnia' => $productosPirotecnia,
        'categorias' => $categorias,
        'resenas' => $resenas,
    ]);
});

Route::get('/dashboard', [DashboardController::class, 'index'])
    ->middleware(['auth', 'verified'])
    ->name('dashboard');

Route::middleware('auth')->group(function () {
    Route::get('/profile', [ProfileController::class, 'edit'])->name('profile.edit');
    Route::patch('/profile', [ProfileController::class, 'update'])->name('profile.update');
    Route::delete('/profile', [ProfileController::class, 'destroy'])->name('profile.destroy');

    // Vista de solo lectura de precios/catálogo — vendedor y admin (el vendedor no
    // tiene acceso a los CRUDs reales de productos/categorías/ofertas/etc., ver más abajo).
    Route::get('admin/precios', [PrecioController::class, 'index'])->name('precios.index');

    // Documentación para vendedores — el listado lo ven admin y vendedor (el
    // controller filtra a solo activos para quien no sea admin); crear/editar/
    // eliminar/activar quedan en el grupo role:admin de más abajo.
    Route::get('admin/documentos', [DocumentoController::class, 'index'])->name('documentos.index');

    // Reseñas de la landing — admin y vendedor pueden ver, crear, editar y mostrar/ocultar.
    // Eliminar NO está acá: es solo del admin (ver el grupo role:admin más abajo).
    Route::get('admin/resenas', [ResenaController::class, 'index'])->name('resenas.index');
    Route::get('admin/resenas/create', [ResenaController::class, 'create'])->name('resenas.create');
    Route::post('admin/resenas', [ResenaController::class, 'store'])->name('resenas.store');
    Route::get('admin/resenas/{resena}/edit', [ResenaController::class, 'edit'])->name('resenas.edit');
    Route::put('admin/resenas/{resena}', [ResenaController::class, 'update'])->name('resenas.update');
    Route::patch('admin/resenas/{resena}/toggle-active', [ResenaController::class, 'toggleActive'])->name('resenas.toggle-active');

    // Rutas de Pedidos
    Route::get('admin/pedidos', [PedidoController::class, 'index'])->name('pedidos.index');
    Route::get('admin/pedidos/{pedido}', [PedidoController::class, 'show'])->name('pedidos.show');
    // Edición: admin y vendedor (este último solo de su sucursal, ver autorizarSucursal).
    Route::get('admin/pedidos/{pedido}/editar', [PedidoController::class, 'edit'])->name('pedidos.edit');
    Route::put('admin/pedidos/{pedido}', [PedidoController::class, 'actualizar'])->name('pedidos.update');
    // Checkout mínimo — completar los datos del cliente (DNI, localidad, CP…) sin tocar las líneas del pedido.
    Route::patch('admin/pedidos/{pedido}/cliente', [PedidoController::class, 'actualizarCliente'])->name('pedidos.cliente');
    Route::patch('admin/pedidos/{pedido}/estado', [PedidoController::class, 'cambiarEstado'])->name('pedidos.cambiar-estado');
    // 11.4 — Confirmar la venta en el Sistema Central (admin y vendedor de la sucursal). `confirmacion` devuelve los datos del
    // modal (cuentas, formas de envío, vendedores) y se pide recién al abrirlo: la ficha del pedido no depende del Central.
    Route::get('admin/pedidos/{pedido}/confirmacion', [PedidoConfirmacionController::class, 'datos'])->name('pedidos.confirmacion');
    Route::post('admin/pedidos/{pedido}/confirmar', [PedidoConfirmacionController::class, 'confirmar'])->name('pedidos.confirmar');

    // Gestión de catálogo (categorías/subcategorías/productos/ofertas/códigos de
    // descuento/add-ons) — reservada a admin; el vendedor solo consulta desde
    // admin/precios de arriba, sin poder crear/editar/eliminar nada de esto.
    Route::middleware('role:admin')->group(function () {
        Route::resource('admin/categorias', CategoriaController::class)->names([
            'index' => 'categorias.index',
            'create' => 'categorias.create',
            'store' => 'categorias.store',
            'show' => 'categorias.show',
            'edit' => 'categorias.edit',
            'update' => 'categorias.update',
            'destroy' => 'categorias.destroy',
        ]);

        Route::resource('admin/subcategorias', SubcategoriaController::class)->names([
            'index' => 'subcategorias.index',
            'create' => 'subcategorias.create',
            'store' => 'subcategorias.store',
            'show' => 'subcategorias.show',
            'edit' => 'subcategorias.edit',
            'update' => 'subcategorias.update',
            'destroy' => 'subcategorias.destroy',
        ]);

        Route::post('admin/productos/aumento-precios', [ProductoController::class, 'aumentarPrecios'])->name('productos.aumento-precios');
        Route::post('admin/productos/baja-precios', [ProductoController::class, 'bajarPrecios'])->name('productos.baja-precios');
        // Catálogo imprimible. Tiene que ir ANTES del resource: si no, productos/{producto} lo captura y da 404.
        Route::get('admin/productos/catalogo', [ProductoController::class, 'catalogo'])->name('productos.catalogo');
        Route::resource('admin/productos', ProductoController::class)->names([
            'index' => 'productos.index',
            'create' => 'productos.create',
            'store' => 'productos.store',
            'show' => 'productos.show',
            'edit' => 'productos.edit',
            'update' => 'productos.update',
            'destroy' => 'productos.destroy',
        ]);
        Route::patch('admin/productos/{producto}/toggle-featured', [ProductoController::class, 'toggleFeatured'])->name('productos.toggle-featured');

        Route::resource('admin/combos', ComboController::class)->names([
            'index' => 'combos.index',
            'create' => 'combos.create',
            'store' => 'combos.store',
            'show' => 'combos.admin-show',
            'edit' => 'combos.edit',
            'update' => 'combos.update',
            'destroy' => 'combos.destroy',
        ]);
        Route::patch('admin/combos/{combo}/toggle-featured', [ComboController::class, 'toggleFeatured'])->name('combos.toggle-featured');

        Route::resource('admin/ofertas', OfertaController::class)->names([
            'index' => 'ofertas.index',
            'create' => 'ofertas.create',
            'store' => 'ofertas.store',
            'show' => 'ofertas.show',
            'edit' => 'ofertas.edit',
            'update' => 'ofertas.update',
            'destroy' => 'ofertas.destroy',
        ]);
        Route::patch('admin/ofertas/{oferta}/toggle-active', [OfertaController::class, 'toggleActive'])->name('ofertas.toggle-active');

        Route::resource('admin/codigos-descuento', CodigoDescuentoController::class)->names([
            'index' => 'codigos-descuento.index',
            'create' => 'codigos-descuento.create',
            'store' => 'codigos-descuento.store',
            'show' => 'codigos-descuento.show',
            'edit' => 'codigos-descuento.edit',
            'update' => 'codigos-descuento.update',
            'destroy' => 'codigos-descuento.destroy',
        ]);
        Route::patch('admin/codigos-descuento/{codigo_descuento}/toggle-active', [CodigoDescuentoController::class, 'toggleActive'])->name('codigos-descuento.toggle-active');

        // Add-ons — catálogo global de personalizaciones con costo.
        Route::resource('admin/addons', AddonController::class)->names([
            'index' => 'addons.index',
            'create' => 'addons.create',
            'store' => 'addons.store',
            'show' => 'addons.show',
            'edit' => 'addons.edit',
            'update' => 'addons.update',
            'destroy' => 'addons.destroy',
        ]);
        Route::patch('admin/addons/{addon}/toggle-active', [AddonController::class, 'toggleActive'])->name('addons.toggle-active');

        // Planes de pago con tarjeta — catálogo de recargos por cuotas, usado para
        // calcular el recargo informativo del checkout (no procesa pagos).
        Route::resource('admin/planes-pago', PlanPagoTarjetaController::class)->names([
            'index' => 'planes-pago.index',
            'create' => 'planes-pago.create',
            'store' => 'planes-pago.store',
            'show' => 'planes-pago.show',
            'edit' => 'planes-pago.edit',
            'update' => 'planes-pago.update',
            'destroy' => 'planes-pago.destroy',
        ]);
        Route::patch('admin/planes-pago/{planes_pago}/toggle-active', [PlanPagoTarjetaController::class, 'toggleActive'])->name('planes-pago.toggle-active');

        // Reseñas: eliminar es exclusivo del admin (el resto de la gestión la comparte el vendedor, ver arriba).
        Route::delete('admin/resenas/{resena}', [ResenaController::class, 'destroy'])->name('resenas.destroy');

        // Documentación — alta/edición/borrado reservados a admin (ver admin/documentos GET arriba).
        Route::get('admin/documentos/create', [DocumentoController::class, 'create'])->name('documentos.create');
        Route::post('admin/documentos', [DocumentoController::class, 'store'])->name('documentos.store');
        Route::get('admin/documentos/{documento}/edit', [DocumentoController::class, 'edit'])->name('documentos.edit');
        Route::put('admin/documentos/{documento}', [DocumentoController::class, 'update'])->name('documentos.update');
        Route::delete('admin/documentos/{documento}', [DocumentoController::class, 'destroy'])->name('documentos.destroy');
        Route::patch('admin/documentos/{documento}/toggle-active', [DocumentoController::class, 'toggleActive'])->name('documentos.toggle-active');
    });

    // Ruta de Métricas — datos de facturación, solo admin.
    Route::get('admin/metricas', [MetricasController::class, 'index'])
        ->middleware('role:admin')
        ->name('metricas.index');

    // Sucursales: nombre, WhatsApp, punto del Central y qué provincias atiende cada una — solo admin (middleware role:admin, como
    // el resto del panel de gestión; el vendedor recibe 403 y quien no inició sesión va al login).
    Route::middleware('role:admin')->group(function () {
        Route::get('admin/sucursales', [SucursalController::class, 'index'])->name('sucursales.index');
        Route::put('admin/sucursales', [SucursalController::class, 'update'])->name('sucursales.update');
    });

    // Rutas de Usuarios (alta y gestión de roles) — solo admin.
    Route::resource('admin/usuarios', UsuarioController::class)->except('show')->middleware('role:admin')->names([
        'index' => 'usuarios.index',
        'create' => 'usuarios.create',
        'store' => 'usuarios.store',
        'edit' => 'usuarios.edit',
        'update' => 'usuarios.update',
        'destroy' => 'usuarios.destroy',
    ]);

    // Configuración de envío gratis — solo admin.
    Route::get('admin/configuracion/envio', [ConfiguracionEnvioController::class, 'edit'])
        ->middleware('role:admin')
        ->name('configuracion-envio.edit');
    Route::patch('admin/configuracion/envio', [ConfiguracionEnvioController::class, 'update'])
        ->middleware('role:admin')
        ->name('configuracion-envio.update');
});

require __DIR__.'/auth.php';
