<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** A deactivated user loses access at once, even with a token issued earlier. */
class EnsureUserIsActive
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if ($user && $user->is_active === false) {
            $user->currentAccessToken()?->delete();

            return response()->json(['message' => 'This account is turned off. Please ask the shop admin.'], 401);
        }

        return $next($request);
    }
}
