<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Role;
use Illuminate\Http\Request;
use App\Http\Requests\StoreRoleRequest;
use App\Http\Requests\UpdateRoleRequest;
use App\Support\PermissionCatalog;
use Illuminate\Validation\Rule;


class RoleController extends Controller
{



    /**
     * Display a listing of the resource.
     */
public function index(Request $request)
{
    // Get logged-in user
    $user = $request->user();

    $roles = Role::all()->map(function (Role $role): Role {
        $role->setAttribute('effective_permissions', PermissionCatalog::forRole($role));
        return $role;
    });

    return response()->json([
        'success' => true,
        'data' => $roles
    ]);
}


    /**
     * Store a newly created resource in storage.
     */
    public function store(StoreRoleRequest $request)
    {
        $user = $request->user();

        if (!$user) {
            return response()->json([
                'success' => false,
                'message' => 'Please login first'
            ], 401);
        }

        $data = $request->validated();
        if (!PermissionCatalog::isAdmin($user) && ((int) $data['access_level'] >= 100 || strtolower($data['name']) === 'admin')) {
            return response()->json(['success' => false, 'message' => 'Only admins can create an Admin role.'], 403);
        }

        $role = Role::create($data);
        $role->setAttribute('effective_permissions', PermissionCatalog::forRole($role));
        return response()->json([
            'success' => true,
            'message' => 'Role created successfully',
            'data' => $role
        ], 201);
    }

    public function customizePermissions(Request $request, string $role): mixed
    {
        if (!PermissionCatalog::isAdmin($request->user())) {
            return response()->json(['success' => false, 'message' => 'Only admins can customize role permissions.'], 403);
        }

        $validated = $request->validate([
            'permissions' => ['required', 'array'],
            'permissions.*' => ['string', 'distinct', Rule::in(PermissionCatalog::keys())],
        ]);
        $selectedRole = Role::findOrFail($role);
        if (PermissionCatalog::isAdminRole($selectedRole)) {
            return response()->json(['success' => false, 'message' => 'Admin roles always retain every permission.'], 422);
        }
        $selectedRole->permission_mode = 'custom';
        $selectedRole->permissions = array_values(array_unique($validated['permissions']));
        $selectedRole->save();
        $selectedRole->setAttribute('effective_permissions', PermissionCatalog::forRole($selectedRole));

        return response()->json(['success' => true, 'message' => 'Role permissions updated.', 'data' => $selectedRole]);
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

        $role = Role::find($id);

        if (!$role) {
            return response()->json([
                'success' => false,
                'message' => 'Role not found'
            ], 404);
        }

        $role->setAttribute('effective_permissions', PermissionCatalog::forRole($role));

        return response()->json([
            'success' => true,
            'data' => $role
        ]);
    }

    /**
     * Update the specified resource in storage.
     */
    public function update(UpdateRoleRequest $request, string $id)
    {
        $user = $request->user();

        if (!$user) {
            return response()->json([
                'success' => false,
                'message' => 'Please login first'
            ], 401);
        }

        $role = Role::find($id);

        if (!$role) {
            return response()->json([
                'success' => false,
                'message' => 'Role not found'
            ], 404);
        }

        $data = $request->validated();
        if (!PermissionCatalog::isAdmin($user) && PermissionCatalog::isAdminRole($role)) {
            return response()->json(['success' => false, 'message' => 'Only admins can change the Admin role.'], 403);
        }
        if (!PermissionCatalog::isAdmin($user) && ((int) $data['access_level'] >= 100 || strtolower($data['name']) === 'admin')) {
            return response()->json(['success' => false, 'message' => 'Only admins can promote a role to Admin.'], 403);
        }
        $role->update($data);
        $role->setAttribute('effective_permissions', PermissionCatalog::forRole($role));

        return response()->json([
            'success' => true,
            'message' => 'Role updated successfully',
            'data' => $role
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

        $role = Role::find($id);

        if (!$role) {
            return response()->json([
                'success' => false,
                'message' => 'Role not found'
            ], 404);
        }

        if (!PermissionCatalog::isAdmin($user) && PermissionCatalog::isAdminRole($role)) {
            return response()->json(['success' => false, 'message' => 'Only admins can delete an Admin role.'], 403);
        }

        $role->delete();

        return response()->json([
            'success' => true,
            'message' => 'Role deleted successfully'
        ]);
    }
}
