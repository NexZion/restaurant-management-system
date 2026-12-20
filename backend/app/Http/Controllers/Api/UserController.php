<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Support\Facades\Validator;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use App\Models\User;
use App\Http\Requests\UserIndexRequest;
use App\Http\Requests\StoreUserRequest;
use App\Http\Requests\UpdateUserRequest;
use App\Models\Branch;
use App\Models\Role;
use App\Support\PermissionCatalog;
use App\Support\BranchContext;
use Illuminate\Validation\Rule;


class UserController extends Controller
{
    /**
     * Display a listing of the resource.
     */
    public function index(UserIndexRequest $request)
    {
        $user = $request->user();

        if (!$user) {
            return response()->json([
                'success' => false,
                'message' => 'Please login first'
            ], 401);
        }

        $filters = $request->validated();
        $sortBy = $filters['sort_by'] ?? 'created_at';
        $sortDirection = $filters['sort_direction'] ?? 'desc';

        $users = User::with(['role', 'branch'])
            ->when(BranchContext::id($request), fn ($query, $branchId) => $query->where('branch_id', $branchId))
            ->applyFilters($filters)
            ->orderBy($sortBy, $sortDirection)
            ->orderByDesc('id')
            ->paginate($filters['per_page'] ?? 70)
            ->withQueryString();

        $users->getCollection()->transform(function (User $user): User {
            $user->setAttribute('effective_permissions', $user->effectivePermissions());
            return $user;
        });

        return response()->json($users);
    }

    /**
     * Store a newly created resource in storage.
     */
    public function store(StoreUserRequest $request)
    {
        $user = $request->user();

        if (!$user) {
            return response()->json([
                'success' => false,
                'message' => 'Please login first'
            ], 401);
        }


        $data = $request->validated();
        if ($branchId = BranchContext::id($request)) {
            $data['branch_id'] = $branchId;
        }
        $assignedRole = Role::findOrFail($data['role_id']);
        if (!PermissionCatalog::isAdmin($user) && PermissionCatalog::isAdminRole($assignedRole)) {
            return response()->json(['success' => false, 'message' => 'Only admins can assign the Admin role.'], 403);
        }

        if ($request->hasFile('image')) {
            $data['image'] = $request->file('image')->store('users', 'public');
        }

        $data['password'] = Hash::make($data['password']);
        $newUser = User::create($data);

        return response()->json([
            'success' => true,
            'message' => 'User created successfully',
            'data' => $newUser
        ], 201);
    }

    public function customizePermissions(Request $request, string $user): mixed
    {
        if (!PermissionCatalog::isAdmin($request->user())) {
            return response()->json(['success' => false, 'message' => 'Only admins can customize user permissions.'], 403);
        }

        $validated = $request->validate([
            'permission_mode' => ['required', 'in:inherit,custom'],
            'permissions' => ['required_if:permission_mode,custom', 'array'],
            'permissions.*' => ['string', 'distinct', Rule::in(PermissionCatalog::keys())],
        ]);
        $selectedUser = User::query()
            ->when(BranchContext::id($request), fn ($query, $branchId) => $query->where('branch_id', $branchId))
            ->findOrFail($user);

        if (PermissionCatalog::isAdmin($selectedUser)) {
            return response()->json(['success' => false, 'message' => 'Admin users always retain every permission.'], 422);
        }

        $selectedUser->permission_mode = $validated['permission_mode'];
        $selectedUser->permissions = $validated['permission_mode'] === 'custom'
            ? array_values(array_unique($validated['permissions'] ?? []))
            : null;
        $selectedUser->save();
        $selectedUser->setAttribute('effective_permissions', $selectedUser->effectivePermissions());

        return response()->json(['success' => true, 'message' => 'User permissions updated.', 'data' => $selectedUser]);
    }

    /**
     * Display the specified resource.
     */
    public function show(Request $request, string $id)
    {
        $user = $request->user();

        if (!$user) {
            return response()->json([
                'success' => false,
                'message' => 'Please login first'
            ], 401);
        }

        $selectedUser = User::with(['role', 'branch'])
            ->when(BranchContext::id($request), fn ($query, $branchId) => $query->where('branch_id', $branchId))
            ->find($id);

        if (!$selectedUser) {
            return response()->json([
                'success' => false,
                'message' => 'User not found'
            ], 404);
        }

        $selectedUser->setAttribute('effective_permissions', $selectedUser->effectivePermissions());

        return response()->json([
            'success' => true,
            'data' => $selectedUser
        ]);
    }

    /**
     * Update the specified resource in storage.
     */
    public function update(UpdateUserRequest $request, string $id)
    {
        $user = $request->user();

        if (!$user) {
            return response()->json([
                'success' => false,
                'message' => 'Please login first'
            ], 401);
        }

        $selectedUser = User::with(['role', 'branch'])
            ->when(BranchContext::id($request), fn ($query, $branchId) => $query->where('branch_id', $branchId))
            ->find($id);

        if (!$selectedUser) {
            return response()->json([
                'success' => false,
                'message' => 'User not found'
            ], 404);
        }

        if (!PermissionCatalog::isAdmin($user) && PermissionCatalog::isAdmin($selectedUser)) {
            return response()->json(['success' => false, 'message' => 'Only admins can change an Admin user.'], 403);
        }

        $data = $request->validated();
        if ($branchId = BranchContext::id($request)) {
            $data['branch_id'] = $branchId;
        }
        $assignedRole = Role::findOrFail($data['role_id'] ?? $selectedUser->role_id);
        if (!PermissionCatalog::isAdmin($user) && PermissionCatalog::isAdminRole($assignedRole)) {
            return response()->json(['success' => false, 'message' => 'Only admins can assign the Admin role.'], 403);
        }
        $oldImage = null;

        if ($request->hasFile('image')) {
            $newImage = $request->file('image')->store('users', 'public');
            $oldImage = $selectedUser->image;
            $data['image'] = $newImage;
        } elseif ($request->boolean('remove_image') && $selectedUser->image) {
            $oldImage = $selectedUser->image;
            $data['image'] = null;
        }
        unset($data['remove_image']);

        if (isset($data['password'])) {
            $data['password'] = Hash::make($data['password']);
        }
        $selectedUser->update($data);
        if ($oldImage) {
            Storage::disk('public')->delete($oldImage);
        }

        return response()->json([
            'success' => true,
            'message' => 'User updated successfully',
            'data' => $selectedUser
        ]);
    }
    /**
     * Remove the specified resource from storage.
     */
    public function destroy(Request $request, string $id)
    {
        $user = $request->user();

        if (!$user) {
            return response()->json([
                'success' => false,
                'message' => 'Please login first'
            ], 401);
        }

        $selectedUser = User::with(['role', 'branch'])
            ->when(BranchContext::id($request), fn ($query, $branchId) => $query->where('branch_id', $branchId))
            ->find($id);

        if (!$selectedUser) {
            return response()->json([
                'success' => false,
                'message' => 'User not found'
            ], 404);
        }

        $isProtectedUser =
            (int) $selectedUser->role->access_level === 5 ||
            PermissionCatalog::isAdmin($selectedUser);

        if ($isProtectedUser) {
            return response()->json([
                'success' => false,
                'message' => 'Level 5 and admin users cannot be deleted'
            ], 403);
        }

        $selectedUser->status = 'inactive';
        $selectedUser->is_active = 0;
        $selectedUser->save();

        $selectedUser->delete();

        return response()->json([
            'success' => true,
            'message' => 'User deleted successfully'
        ]);
    }
}
