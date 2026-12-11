<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\URL;

class ExportFile extends Model
{
    const UPDATED_AT = null;

    /** Hours a download link stays valid. */
    public const LINK_MINUTES = 30;

    /** Days a file is kept before the daily clean-up removes it. */
    public const KEEP_DAYS = 7;

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['created_at' => 'datetime', 'size' => 'integer', 'rows' => 'integer'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** A short-lived signed link, relative so it works behind the dev proxy and any domain. */
    public function downloadUrl(): string
    {
        return URL::temporarySignedRoute('exports.download', now()->addMinutes(self::LINK_MINUTES), ['exportFile' => $this->id], absolute: false);
    }

    public function present(): array
    {
        return [
            'id' => $this->id,
            'title' => $this->title,
            'file_name' => $this->file_name,
            'format' => $this->format,
            'size' => $this->size,
            'rows' => $this->rows,
            'created_at' => $this->created_at,
            'download_url' => $this->downloadUrl(),
        ];
    }
}
