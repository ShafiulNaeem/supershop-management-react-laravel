<?php

namespace App\Http\Controllers\Api\V1;

use App\Concerns\ListsRecords;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Audit;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;

class UserController extends Controller
{
    use ListsRecords;

    private function list(Request $request): Builder
    {
        return $this->applyList(User::query()->with('roles:id,name'), $request, [
            'search' => ['name', 'email', 'phone'],
            'filters' => [
                'is_active' => 'bool',
                'role' => fn (Builder $q, $role) => $q->whereHas('roles', fn ($r) => $r->where('name', $role)),
            ],
            'sorts' => ['name', 'email', 'created_at'],
            'default_sort' => 'name',
        ]);
    }

    private function present(User $user): array
    {
        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'phone' => $user->phone,
            'role' => $user->roles->first()?->name,
            'is_active' => $user->is_active,
            'created_at' => $user->created_at,
        ];
    }

    public function index(Request $request)
    {
        $page = $this->paginateList($this->list($request), $request);
        $page->getCollection()->transform(fn (User $u) => $this->present($u));

        return $page;
    }

    public function export(Request $request)
    {
        return $this->exportCsv($this->list($request), 'staff', [
            'Name' => fn (User $u) => $u->name,
            'Email' => fn (User $u) => $u->email,
            'Phone' => fn (User $u) => $u->phone,
            'Role' => fn (User $u) => $u->roles->first()?->name,
            'Status' => fn (User $u) => $u->is_active ? 'Active' : 'Inactive',
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $this->validated($request);
        if ($denied = $this->guardAdminRole($request, $data['role'])) {
            return $denied;
        }
        $user = User::create($data);
        $user->syncRoles([$data['role']]);
        Audit::log('user.created', "Created staff account {$user->name} ({$data['role']})", $user);

        return response()->json(['message' => 'Staff account created.', 'data' => $this->present($user->load('roles'))], 201);
    }

    public function show(User $user): array
    {
        return $this->present($user->load('roles'));
    }

    public function update(Request $request, User $user): JsonResponse
    {
        $data = $this->validated($request, $user);
        if ($denied = $this->guardAdminRole($request, $data['role'], $user)) {
            return $denied;
        }

        if ($user->is($request->user())) {
            if (array_key_exists('is_active', $data) && ! $data['is_active']) {
                return $this->selfError('is_active', 'You cannot turn off your own account.');
            }
            if ($user->isSuperAdmin() && $data['role'] !== User::SUPER_ROLE) {
                return $this->selfError('role', 'You cannot remove the Admin role from yourself.');
            }
        }

        if (empty($data['password'])) {
            unset($data['password']);
        }
        $oldRole = $user->roles->pluck('name')->first();
        $user->update($data);
        $user->syncRoles([$data['role']]);
        if ($oldRole !== $data['role']) {
            Audit::log('user.role_changed', "Changed {$user->name}'s role from {$oldRole} to {$data['role']}", $user);
        }

        // A turned-off account is logged out everywhere.
        if (! $user->is_active) {
            $user->tokens()->delete();
        }

        return response()->json(['message' => 'Staff account updated.', 'data' => $this->present($user->load('roles'))]);
    }

    public function destroy(Request $request, User $user): JsonResponse
    {
        if ($user->is($request->user())) {
            return response()->json(['message' => 'You cannot delete your own account.'], 422);
        }
        if ($denied = $this->guardAdminRole($request, '', $user)) {
            return $denied;
        }
        // Sales and purchases will point to users from phase 2 on, so accounts are turned off, not deleted.
        $user->update(['is_active' => false]);
        $user->tokens()->delete();
        Audit::log('user.deactivated', "Turned off {$user->name}'s account", $user);

        return response()->json(['message' => 'Staff account turned off. Their past records stay.']);
    }

    private function validated(Request $request, ?User $user = null): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:150'],
            'email' => ['required', 'email', 'max:150', Rule::unique('users')->ignore($user)],
            'phone' => ['nullable', 'string', 'max:20', Rule::unique('users')->ignore($user)],
            'password' => [$user ? 'nullable' : 'required', 'string', Password::min(8)],
            'role' => ['required', Rule::exists('roles', 'name')],
            'is_active' => ['boolean'],
        ]);
    }

    /** Only an Admin may hand out the Admin role or change an Admin's account. */
    private function guardAdminRole(Request $request, string $role, ?User $target = null): ?JsonResponse
    {
        if ($request->user()->isSuperAdmin()) {
            return null;
        }
        if ($role === User::SUPER_ROLE || $target?->isSuperAdmin()) {
            return response()->json(['message' => 'Only an Admin can give the Admin role or change an Admin account.'], 403);
        }

        return null;
    }

    private function selfError(string $field, string $message): JsonResponse
    {
        return response()->json(['message' => $message, 'errors' => [$field => [$message]]], 422);
    }
}
