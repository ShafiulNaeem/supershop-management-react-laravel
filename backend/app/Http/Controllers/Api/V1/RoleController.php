<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Audit;
use App\Support\PermissionCatalog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Spatie\Permission\Models\Role;

class RoleController extends Controller
{
    /** Roles with their permissions and how many staff use each. */
    public function index(): JsonResponse
    {
        $roles = Role::with('permissions:id,name')->orderBy('id')->get()
            ->map(fn (Role $role) => $this->present($role));

        return response()->json(['data' => $roles]);
    }

    /** AUTH-04: the permission matrix the role screen draws, with plain-language labels. */
    public function permissions(): JsonResponse
    {
        $labels = PermissionCatalog::actionLabels();
        $modules = collect(PermissionCatalog::modules())->map(fn ($def, $module) => [
            'module' => $module,
            'label' => $def['label'],
            'permissions' => collect($def['actions'])->map(fn ($action) => [
                'name' => "{$module}.{$action}",
                'action' => $action,
                'label' => $labels[$action] ?? $action,
            ])->values(),
        ])->values();

        return response()->json(['data' => $modules]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $this->validated($request);
        $role = Role::create(['name' => $data['name'], 'guard_name' => 'web']);
        $role->syncPermissions($data['permissions'] ?? []);
        Audit::log('role.created', "Created role {$role->name} with ".count($data['permissions'] ?? []).' permissions', $role, ['permissions' => $data['permissions'] ?? []]);

        return response()->json(['message' => 'Role created.', 'data' => $this->present($role)], 201);
    }

    public function update(Request $request, Role $role): JsonResponse
    {
        if ($role->name === User::SUPER_ROLE) {
            return response()->json(['message' => 'The Admin role always has every permission and cannot be changed.'], 422);
        }
        $data = $this->validated($request, $role);
        $before = $role->permissions->pluck('name')->all();
        $oldName = $role->name;
        $role->update(['name' => $data['name']]);
        $role->syncPermissions($data['permissions'] ?? []);
        $after = $data['permissions'] ?? [];
        $added = array_values(array_diff($after, $before));
        $removed = array_values(array_diff($before, $after));
        Audit::log('role.updated', "Changed role {$oldName}".($oldName !== $role->name ? " (renamed to {$role->name})" : '')
            .': '.count($added).' permissions added, '.count($removed).' removed', $role, ['added' => $added, 'removed' => $removed]);

        return response()->json(['message' => 'Role updated.', 'data' => $this->present($role)]);
    }

    public function destroy(Role $role): JsonResponse
    {
        if ($role->name === User::SUPER_ROLE) {
            return response()->json(['message' => 'The Admin role cannot be deleted.'], 422);
        }
        if ($this->staffCount($role) > 0) {
            return response()->json(['message' => 'Staff still use this role. Give them another role first.'], 422);
        }
        Audit::log('role.deleted', "Deleted role {$role->name}", $role);
        $role->delete();

        return response()->json(['message' => 'Role deleted.']);
    }

    /**
     * Counted on the pivot table: spatie's $role->users() looks the user model up by guard,
     * which fails under the sanctum guard.
     */
    private function staffCount(Role $role): int
    {
        return DB::table(config('permission.table_names.model_has_roles'))
            ->where('role_id', $role->id)
            ->where('model_type', (new User)->getMorphClass())
            ->count();
    }

    private function present(Role $role): array
    {
        $isAdmin = $role->name === User::SUPER_ROLE;

        return [
            'id' => $role->id,
            'name' => $role->name,
            'is_admin' => $isAdmin,
            'users_count' => $this->staffCount($role),
            'permissions' => $isAdmin ? PermissionCatalog::names() : $role->permissions->pluck('name')->values(),
        ];
    }

    private function validated(Request $request, ?Role $role = null): array
    {
        $data = $request->validate([
            'name' => [
                'required', 'string', 'max:50',
                Rule::notIn([User::SUPER_ROLE]),
                Rule::unique('roles')->where('guard_name', 'web')->ignore($role),
            ],
            'permissions' => ['array'],
            'permissions.*' => ['string', Rule::in(PermissionCatalog::names())],
        ], ['name.not_in' => 'This name is reserved.']);

        // Nobody but an Admin may hand out a permission they do not have themselves.
        $actor = $request->user();
        if (! $actor->isSuperAdmin()) {
            $extra = array_diff($data['permissions'] ?? [], $actor->permissionNames());
            if ($extra !== []) {
                throw ValidationException::withMessages([
                    'permissions' => 'You can only give permissions you have yourself.',
                ]);
            }
        }

        return $data;
    }
}
