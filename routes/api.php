<?php

use App\Http\Controllers\CodigoDescuentoValidacionController;
use App\Http\Controllers\StockCarritoController;
use App\Http\Controllers\TiendaController;
use Illuminate\Support\Facades\Route;

Route::get('/productos/{producto}/precio', [TiendaController::class, 'precio'])->name('api.productos.precio');

Route::post('/codigos-descuento/validar', [CodigoDescuentoValidacionController::class, 'validar'])->middleware('throttle:validar-cupon')->name('api.codigos-descuento.validar');

// Stock actual de las líneas del carrito (columnas locales: sin HTTP al Central). Lo consultan el carrito, el drawer y el checkout.
Route::post('/carrito/stock', StockCarritoController::class)->middleware('throttle:stock-carrito')->name('api.carrito.stock');
