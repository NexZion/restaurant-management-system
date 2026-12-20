<?php

namespace App\Support;

use Illuminate\Http\Request;

class BranchContext
{
    public static function id(Request $request): ?int
    {
        $context = $request->attributes->get('branch_context');
        if ($context === 'all') {
            return null;
        }
        if ($context !== null && $context !== 'all') {
            return (int) $context;
        }

        return $request->user()?->branch_id ? (int) $request->user()->branch_id : null;
    }

    public static function isAll(Request $request): bool
    {
        return $request->attributes->get('branch_context') === 'all';
    }
}
