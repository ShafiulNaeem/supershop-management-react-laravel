<?php

namespace App\Support;

use App\Models\AuditLog;
use Illuminate\Database\Eloquent\Model;

/** AUTH-06: who did what and when, for price, stock, waste, void and permission changes. */
class Audit
{
    /** @param  array<string, mixed>  $properties */
    public static function log(string $action, string $description, ?Model $subject = null, array $properties = []): void
    {
        AuditLog::create([
            'user_id' => auth()->id(),
            'action' => $action,
            'subject_type' => $subject?->getMorphClass(),
            'subject_id' => $subject?->getKey(),
            'description' => mb_substr($description, 0, 500),
            'properties' => $properties ?: null,
            'ip' => request()?->ip(),
        ]);
    }
}
