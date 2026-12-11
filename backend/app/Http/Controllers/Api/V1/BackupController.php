<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Services\BackupService;
use App\Support\Audit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use RuntimeException;

class BackupController extends Controller
{
    public function __construct(private BackupService $backups) {}

    public function index(): JsonResponse
    {
        return response()->json(['data' => $this->backups->list(), 'driver' => config('database.connections.'.config('database.default').'.driver')]);
    }

    public function store(): JsonResponse
    {
        try {
            $backup = $this->backups->create();
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }
        Audit::log('backup.created', "Made a backup: {$backup['name']}");

        return response()->json(['message' => 'Backup made. Download it and keep a copy outside this computer too.', 'data' => $backup], 201);
    }

    public function download(string $name)
    {
        try {
            return response()->download($this->backups->path($name));
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 404);
        }
    }

    public function upload(Request $request): JsonResponse
    {
        $request->validate(['file' => ['required', 'file', 'max:512000']]);
        $name = $request->file('file')->getClientOriginalName();
        if (! preg_match('/\.(sqlite|sql)$/i', $name)) {
            return response()->json(['message' => 'Choose a .sqlite or .sql backup file.', 'errors' => ['file' => ['Choose a .sqlite or .sql backup file.']]], 422);
        }
        try {
            $backup = $this->backups->import($request->file('file')->getRealPath(), $name);
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json(['message' => 'Backup file uploaded. You can restore it now.', 'data' => $backup], 201);
    }

    public function restore(Request $request, string $name): JsonResponse
    {
        $request->validate(['confirm' => ['required', 'in:RESTORE']], ['confirm.in' => 'Type RESTORE to confirm.']);
        try {
            $this->backups->restore($name);
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }
        Audit::log('backup.restored', "Restored backup {$name}");

        return response()->json(['message' => 'Data restored. Everyone should sign in again.']);
    }

    public function destroy(string $name): JsonResponse
    {
        try {
            $this->backups->delete($name);
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 404);
        }

        return response()->json(['message' => 'Backup deleted.']);
    }
}
