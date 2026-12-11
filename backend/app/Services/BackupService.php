<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Process;
use RuntimeException;

/**
 * SET-07: database backups in storage/app/backups.
 * SQLite is copied with VACUUM INTO (safe while the shop is running); MySQL uses mysqldump.
 */
class BackupService
{
    public function directory(): string
    {
        $dir = storage_path('app/backups');
        File::ensureDirectoryExists($dir);

        return $dir;
    }

    /** @return array{name: string, size: int, created_at: string} */
    public function create(string $label = 'manual'): array
    {
        $connection = config('database.default');
        $driver = config("database.connections.{$connection}.driver");
        $stamp = now()->format('Y-m-d_His');

        if ($driver === 'sqlite') {
            $name = "backup_{$stamp}_{$label}.sqlite";
            $path = $this->directory().'/'.$name;
            DB::statement('VACUUM INTO ?', [$path]);
        } elseif (in_array($driver, ['mysql', 'mariadb'], true)) {
            $name = "backup_{$stamp}_{$label}.sql";
            $path = $this->directory().'/'.$name;
            $c = config("database.connections.{$connection}");
            $result = Process::env(['MYSQL_PWD' => (string) $c['password']])->timeout(600)->run([
                'mysqldump', '--single-transaction', '--routines', '--no-tablespaces',
                '-h', (string) $c['host'], '-P', (string) $c['port'], '-u', (string) $c['username'],
                '--result-file='.$path, (string) $c['database'],
            ]);
            if (! $result->successful()) {
                throw new RuntimeException('mysqldump failed: '.trim($result->errorOutput()));
            }
        } else {
            throw new RuntimeException("Backups are not supported for the {$driver} database.");
        }

        return $this->info($name);
    }

    /** @return list<array{name: string, size: int, created_at: string}> */
    public function list(): array
    {
        $files = collect(File::files($this->directory()))
            ->filter(fn ($f) => preg_match('/^backup_.*\.(sqlite|sql)$/', $f->getFilename()))
            ->sortByDesc(fn ($f) => $f->getMTime())
            ->map(fn ($f) => $this->info($f->getFilename()))
            ->values();

        return $files->all();
    }

    public function path(string $name): string
    {
        if (! preg_match('/^backup_[A-Za-z0-9_\-]+\.(sqlite|sql)$/', $name)) {
            throw new RuntimeException('Invalid backup name.');
        }
        $path = $this->directory().'/'.$name;
        if (! File::exists($path)) {
            throw new RuntimeException('Backup not found.');
        }

        return $path;
    }

    /** Restore a backup. A fresh backup of the current data is taken first, so a restore can be undone. */
    public function restore(string $name): void
    {
        $path = $this->path($name);
        $this->create('before-restore');
        $connection = config('database.default');
        $driver = config("database.connections.{$connection}.driver");

        if ($driver === 'sqlite') {
            if (! str_ends_with($name, '.sqlite')) {
                throw new RuntimeException('This backup was made from MySQL and cannot be restored into SQLite.');
            }
            $this->assertSqlite($path);
            $target = config("database.connections.{$connection}.database");
            DB::disconnect($connection);
            File::copy($path, $target);
            DB::reconnect($connection);
        } else {
            if (! str_ends_with($name, '.sql')) {
                throw new RuntimeException('This backup was made from SQLite and cannot be restored into MySQL.');
            }
            $c = config("database.connections.{$connection}");
            $result = Process::env(['MYSQL_PWD' => (string) $c['password']])->timeout(1200)
                ->input(File::get($path))
                ->run(['mysql', '-h', (string) $c['host'], '-P', (string) $c['port'], '-u', (string) $c['username'], (string) $c['database']]);
            if (! $result->successful()) {
                throw new RuntimeException('Restore failed: '.trim($result->errorOutput()));
            }
        }
        cache()->flush();
    }

    /** Save an uploaded backup file into the backup folder so it can be restored. */
    public function import(string $uploadedPath, string $originalName): array
    {
        $ext = str_ends_with(strtolower($originalName), '.sql') ? 'sql' : 'sqlite';
        if ($ext === 'sqlite') {
            $this->assertSqlite($uploadedPath);
        }
        $name = 'backup_'.now()->format('Y-m-d_His').'_uploaded.'.$ext;
        File::copy($uploadedPath, $this->directory().'/'.$name);

        return $this->info($name);
    }

    public function delete(string $name): void
    {
        File::delete($this->path($name));
    }

    /** Keep only the newest $keep automatic backups. */
    public function prune(int $keep): int
    {
        $auto = collect($this->list())->filter(fn ($b) => str_contains($b['name'], '_daily.'))->values();
        $removed = 0;
        foreach ($auto->slice($keep) as $b) {
            File::delete($this->directory().'/'.$b['name']);
            $removed++;
        }

        return $removed;
    }

    private function assertSqlite(string $path): void
    {
        $head = (string) file_get_contents($path, false, null, 0, 16);
        if (! str_starts_with($head, 'SQLite format 3')) {
            throw new RuntimeException('This file is not a Super Shop backup.');
        }
    }

    private function info(string $name): array
    {
        $path = $this->directory().'/'.$name;

        return ['name' => $name, 'size' => File::size($path), 'created_at' => date('Y-m-d H:i:s', File::lastModified($path))];
    }
}
