<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Support\PermissionCatalog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class BranchContextController extends Controller
{
    public function switch(Request $request): JsonResponse
    {
        if (!PermissionCatalog::isAdmin($request->user())) {
            return response()->json(['success' => false, 'message' => 'Only admins can switch branch context.'], 403);
        }

        $validated = $request->validate(['context' => ['required', 'string', 'max:32']]);
        $nextContext = $validated['context'];
        if ($nextContext !== 'all' && (!ctype_digit($nextContext) || !Branch::whereKey((int) $nextContext)->exists())) {
            return response()->json(['success' => false, 'message' => 'Select a valid branch.'], 422);
        }

        DB::table('branch_context_logs')->insert([
            'user_id' => $request->user()->id,
            'from_context' => (string) $request->header('X-Branch-Context', 'all'),
            'to_context' => $nextContext,
            'created_at' => now(),
        ]);

        return response()->json(['success' => true, 'context' => $nextContext]);
    }

    public function history(): JsonResponse
    {
        $history = DB::table('branch_context_logs')
            ->join('users', 'users.id', '=', 'branch_context_logs.user_id')
            ->select(['branch_context_logs.id', 'users.name as user_name', 'branch_context_logs.from_context', 'branch_context_logs.to_context', 'branch_context_logs.created_at'])
            ->latest('branch_context_logs.created_at')
            ->limit(200)
            ->get();

        return response()->json(['success' => true, 'data' => $history]);
    }
}
