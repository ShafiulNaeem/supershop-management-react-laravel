<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\ExportFile;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

/** Files the server made for "Download" (CMN-03): list, download by signed link, delete. */
class ExportFileController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $files = ExportFile::where('user_id', $request->user()->id)
            ->where('created_at', '>=', now()->subDays(ExportFile::KEEP_DAYS))
            ->latest('id')->limit(30)->get();

        return response()->json(['data' => $files->map->present(), 'keep_days' => ExportFile::KEEP_DAYS]);
    }

    /** Reached through a signed, short-lived URL, so the browser can download it directly. */
    public function download(ExportFile $exportFile)
    {
        if (! Storage::disk('local')->exists($exportFile->path)) {
            return response()->json(['message' => 'This file has been cleaned up. Please download it again.'], 410);
        }

        return Storage::disk('local')->download($exportFile->path, $exportFile->file_name);
    }

    public function destroy(Request $request, ExportFile $exportFile): JsonResponse
    {
        abort_unless($exportFile->user_id === $request->user()->id, 403);
        Storage::disk('local')->deleteDirectory(dirname($exportFile->path));
        $exportFile->delete();

        return response()->json(['message' => 'File removed.']);
    }
}
