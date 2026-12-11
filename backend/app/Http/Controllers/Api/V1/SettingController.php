<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Setting;
use App\Support\Audit;
use App\Support\SettingDefaults;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

class SettingController extends Controller
{
    public function index(): JsonResponse
    {
        return response()->json(['data' => Setting::allGrouped()]);
    }

    /** Public: the company name and logo for the login page (null when not set). */
    public function branding(): JsonResponse
    {
        return response()->json(['data' => [
            'name' => trim((string) Setting::get('company', 'name')) ?: null,
            'logo' => Setting::get('company', 'logo') ?: null,
        ]]);
    }

    public function update(Request $request, string $group): JsonResponse
    {
        abort_unless(SettingDefaults::hasGroup($group), 404, 'Unknown settings group.');

        $data = $request->validate(SettingDefaults::rules($group));
        Setting::putGroup($group, $data);
        Audit::log('settings.updated', "Changed {$group} settings", null, $data);

        return response()->json(['message' => 'Settings saved.', 'data' => Setting::allGrouped()]);
    }

    /** SET-01: upload the company logo shown on invoices. */
    public function uploadLogo(Request $request): JsonResponse
    {
        $request->validate(['logo' => ['required', 'image', 'max:1024']], [
            'logo.max' => 'The logo must be 1 MB or smaller.',
        ]);

        $old = Setting::get('company', 'logo');
        if ($old) {
            Storage::disk('public')->delete($old);
        }
        $path = $request->file('logo')->store('logos', 'public');
        Setting::putGroup('company', ['logo' => $path]);

        return response()->json([
            'message' => 'Logo uploaded.',
            'logo_url' => Storage::disk('public')->url($path),
            'data' => Setting::allGrouped(),
        ]);
    }
}
