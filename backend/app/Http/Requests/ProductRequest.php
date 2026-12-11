<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class ProductRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true; // route middleware checks products.create / products.edit
    }

    protected function prepareForValidation(): void
    {
        // Empty strings from the form mean "not set".
        $this->merge(collect(['sku', 'barcode', 'subcategory_id', 'brand', 'description'])
            ->filter(fn ($field) => $this->input($field) === '')
            ->mapWithKeys(fn ($field) => [$field => null])
            ->all());

        // PRD-08: extra barcodes arrive as JSON when the form is sent as multipart.
        if (is_string($this->input('extra_barcodes'))) {
            $this->merge(['extra_barcodes' => json_decode($this->input('extra_barcodes'), true) ?: []]);
        }
    }

    public function rules(): array
    {
        $product = $this->route('product');

        return [
            'name' => ['required', 'string', 'max:200'],
            'sku' => ['nullable', 'string', 'max:50', Rule::unique('products')->ignore($product)],
            'barcode' => ['nullable', 'string', 'max:50', 'regex:/^[A-Za-z0-9\-]+$/', Rule::unique('products')->ignore($product)],
            'category_id' => ['required', Rule::exists('categories', 'id')],
            // CAT-03: a subcategory is optional, but must belong to the chosen category.
            'subcategory_id' => [
                'nullable',
                Rule::exists('subcategories', 'id')->where('category_id', $this->input('category_id')),
            ],
            'brand' => ['nullable', 'string', 'max:100'],
            'description' => ['nullable', 'string', 'max:5000'],
            'unit_id' => ['required', Rule::exists('units', 'id')],
            'cost_price' => ['sometimes', 'numeric', 'min:0', 'max:9999999999'],
            'sale_price' => ['required', 'numeric', 'min:0', 'max:9999999999'],
            'vat_percent' => ['nullable', 'numeric', 'between:0,100'],
            'reorder_level' => ['nullable', 'numeric', 'min:0', 'max:999999999'],
            'track_expiry' => ['boolean'],
            'is_active' => ['boolean'],
            'image' => ['nullable', 'image', 'max:2048'],
            'extra_barcodes' => ['nullable', 'array', 'max:10'],
            'extra_barcodes.*.barcode' => [
                'required', 'string', 'max:64', 'regex:/^[A-Za-z0-9\-]+$/', 'distinct', 'different:barcode',
                Rule::unique('products', 'barcode'),
                Rule::unique('product_barcodes', 'barcode')->where(fn ($q) => $product ? $q->where('product_id', '!=', $product->id) : $q),
            ],
            'extra_barcodes.*.label' => ['nullable', 'string', 'max:50'],
            'extra_barcodes.*.quantity' => ['required', 'numeric', 'gt:0', 'max:100000'],
        ];
    }

    public function messages(): array
    {
        return [
            'barcode.unique' => 'Another product already uses this barcode.',
            'barcode.regex' => 'A barcode can only have letters, numbers and dashes.',
            'sku.unique' => 'Another product already uses this SKU.',
            'subcategory_id.exists' => 'This subcategory does not belong to the selected category.',
            'extra_barcodes.*.barcode.unique' => 'This barcode is already used by another product.',
            'extra_barcodes.*.barcode.distinct' => 'The same barcode is entered twice.',
            'extra_barcodes.*.barcode.different' => 'This is already the main barcode.',
            'extra_barcodes.*.quantity.gt' => 'How many pieces does this pack hold?',
            'image.max' => 'The picture must be 2 MB or smaller.',
        ];
    }
}
