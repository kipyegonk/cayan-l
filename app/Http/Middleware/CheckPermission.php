<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

class CheckPermission
{
    public function handle(Request $request, Closure $next, string $module, string $action)
    {
        $user = $request->user();
        if (! $user) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        // Admins can do everything, same as the frontend treats them
        if ($user->role === 'admin') {
            return $next($request);
        }

        // Everyone else gets exactly what their saved permissions say
        $perms = $user->permissions ?? [];
        if (! empty($perms[$module][$action])) {
            return $next($request);
        }

        return response()->json(['message' => "You do not have permission to {$action} {$module}."], 403);
    }
}
