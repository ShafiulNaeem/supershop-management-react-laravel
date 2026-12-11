<?php

namespace App\Models;

use App\Support\SettingDefaults;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Cache;

class Setting extends Model
{
    protected $fillable = ['group', 'key', 'value'];

    private const CACHE_KEY = 'settings.all';

    /**
     * Every setting group with stored values over the defaults.
     *
     * @return array<string, array<string, mixed>>
     */
    public static function allGrouped(): array
    {
        // Only the saved rows are cached; defaults are merged on every read, so a group added in an
        // update (e.g. "pos") appears even when the cache was written by the older version.
        $stored = Cache::rememberForever(self::CACHE_KEY, fn () => static::all(['group', 'key', 'value'])
            ->map(fn ($row) => [$row->group, $row->key, json_decode($row->value, true)])
            ->all());

        $values = SettingDefaults::all();
        foreach ($stored as [$group, $key, $value]) {
            if (array_key_exists($group, $values)) {
                $values[$group][$key] = $value;
            }
        }

        return $values;
    }

    public static function get(string $group, string $key, mixed $default = null): mixed
    {
        return static::allGrouped()[$group][$key] ?? $default;
    }

    /** @param  array<string, mixed>  $values */
    public static function putGroup(string $group, array $values): void
    {
        foreach ($values as $key => $value) {
            static::updateOrCreate(['group' => $group, 'key' => $key], ['value' => json_encode($value)]);
        }
        Cache::forget(self::CACHE_KEY);
    }
}
