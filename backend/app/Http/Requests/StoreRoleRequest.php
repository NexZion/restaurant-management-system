<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Validation\Rule;
class StoreRoleRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:255', 
            Rule::unique('roles', 'name')->whereNull('deleted_at')],
            'description' => ['nullable', 'string', 'max:255'],
            'access_level' => ['required', 'integer', 'between:1,100'],
            'permission_mode' => ['sometimes', 'in:level,custom'],
        ];
    }

    public function messages(): array
    {
        return [
            'name.required' => 'Role name is required',
            'name.unique' => 'Role already exists',
            'access_level.required' => 'Access level is required',
            'access_level.between' => 'Access level must be between 1 and 100'
        ];
    }

    protected function failedValidation(Validator $validator)
    {
        throw new HttpResponseException(
            response()->json([
                'success' => false,
                'message' => 'Validation failed',
                'errors' => $validator->errors()
            ], 422)
        );
    }
}
