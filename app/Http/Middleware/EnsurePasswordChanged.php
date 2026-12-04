<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

class EnsurePasswordChanged
{
    public function handle(Request $request, Closure $next)
    {
        $user = $request->user();

        if ($user && $user->must_change_password
            && ! $request->is('*auth/change-password', '*auth/logout', '*auth/verify')) {
            return response()->json([
                'message' => 'You must change your temporary password before continuing.',
                'code'    => 'must_change_password',
            ], 403);
        }

        return $next($request);
    }
}
