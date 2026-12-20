<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateRoleRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $roleId = $this->route('role');

        return [
            'name' => [
                'required',
                'string',
                'max:255',
                Rule::unique('roles', 'name')
                    ->whereNull('deleted_at')
                    ->ignore($roleId),
            ],
            'access_level' => ['required', 'integer', 'between:1,100'],
            'description' => ['nullable', 'string', 'max:255'],
            'permission_mode' => ['sometimes', 'in:level,custom'],
        ];
    }

    public function messages(): array
    {
        return [
            'name.required' => 'Role name is required',
            'name.unique' => 'Role already exists'
        ];
    }
}
