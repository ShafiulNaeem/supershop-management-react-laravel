<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

use App\Models\ExportFile;
use App\Models\Setting;
use App\Services\BackupService;
use Illuminate\Support\Facades\Schedule;
use Illuminate\Support\Facades\Storage;

// SET-07: daily automatic backup (run `php artisan schedule:work`, or a cron entry for `schedule:run`).
Artisan::command('backup:run {--label=manual}', function (BackupService $backups) {
    $backup = $backups->create($this->option('label'));
    $this->info("Backup saved: {$backup['name']} (".number_format($backup['size'] / 1024, 1).' KB)');
    if ($this->option('label') === 'daily') {
        $removed = $backups->prune((int) Setting::get('backup', 'keep', 14));
        if ($removed) {
            $this->info("Removed {$removed} old daily backup(s).");
        }
    }
})->purpose('Back up the database to storage/app/backups');

try {
    if (Setting::get('backup', 'daily', true)) {
        Schedule::command('backup:run --label=daily')->dailyAt((string) Setting::get('backup', 'time', '23:30'));
    }
} catch (Throwable) {
    // Settings table not created yet.
}

// Stored export files are removed after a week.
Artisan::command('exports:prune', function () {
    $old = ExportFile::where('created_at', '<', now()->subDays(ExportFile::KEEP_DAYS))->get();
    foreach ($old as $file) {
        Storage::disk('local')->deleteDirectory(dirname($file->path));
        $file->delete();
    }
    $this->info("Removed {$old->count()} old export file(s).");
})->purpose('Delete export files older than a week');
Schedule::command('exports:prune')->dailyAt('03:00');
