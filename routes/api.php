<?php
use Illuminate\Support\Facades\Route;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\CompanyController;
use App\Http\Controllers\CatalogController;
use App\Http\Controllers\ClientController;
use App\Http\Controllers\CompanyController as CompanyCtrl;
use App\Http\Controllers\QuoteController;
use App\Http\Controllers\UserController;
use App\Http\Controllers\StatsController;
use App\Http\Controllers\AuditController;

// Public
Route::post('auth/login',    [AuthController::class, 'login']);
Route::post('auth/verify-code',  [AuthController::class, 'verifyCode']);
Route::post('auth/resend-code',  [AuthController::class, 'resendCode']);
Route::post('auth/register', [AuthController::class, 'register']);

// Authenticated
Route::middleware(['auth:sanctum', 'password.fresh'])->group(function () {
    Route::get('auth/verify',           [AuthController::class, 'verify']);
    Route::post('auth/logout',          [AuthController::class, 'logout']);
    Route::post('auth/change-password', [AuthController::class, 'changePassword']);

    Route::get('company',  [CompanyController::class, 'show']);
    Route::post('company', [CompanyController::class, 'save'])->middleware('can_do:settings,edit');

    // Server-side permission checks: view / add / edit / delete per module
    foreach (['catalog' => CatalogController::class, 'clients' => ClientController::class, 'quotes' => QuoteController::class] as $module => $controller) {
        Route::apiResource($module, $controller)->only(['index', 'show'])->middleware("can_do:{$module},view");
        Route::apiResource($module, $controller)->only(['store'])->middleware("can_do:{$module},add");
        Route::apiResource($module, $controller)->only(['update'])->middleware("can_do:{$module},edit");
        Route::apiResource($module, $controller)->only(['destroy'])->middleware("can_do:{$module},delete");
    }

    Route::get('stats', [StatsController::class, 'index'])->middleware('can_do:stats,view');

    Route::middleware('admin')->group(function () {
        Route::get('users',           [UserController::class, 'index']);
        Route::post('users',          [UserController::class, 'store']);
        Route::put('users/{user}',    [UserController::class, 'update']);
        Route::delete('users/{user}', [UserController::class, 'destroy']);
        Route::post('users/{user}/reset-password', [UserController::class, 'resetPassword']);
        Route::get('audit',           [AuditController::class, 'index']);
    });
});
