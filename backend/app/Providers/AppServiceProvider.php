<?php

namespace App\Providers;

use App\Models\Setting;
use App\Models\User;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        //
    }

    public function boot(): void
    {
        // Admin passes every permission check (AUTH-03).
        Gate::before(fn (User $user) => $user->isSuperAdmin() ? true : null);

        // SET-03: the shop's timezone from settings, so "today" and day-wise reports match the shop clock.
        try {
            if (Schema::hasTable('settings')) {
                $timezone = Setting::get('datetime', 'timezone');
                if ($timezone && in_array($timezone, timezone_identifiers_list(), true)) {
                    config(['app.timezone' => $timezone]);
                    date_default_timezone_set($timezone);
                }
            }
        } catch (\Throwable) {
            // No database yet (fresh install): keep the default.
        }
    }
}
