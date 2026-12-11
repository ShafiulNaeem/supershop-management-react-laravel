<?php

namespace App\Http\Controllers\Api\V1;

use App\Concerns\ListsRecords;
use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Models\Product;
use App\Models\Subcategory;
use App\Models\Unit;
use App\Support\Audit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use OpenSpout\Reader\XLSX\Reader as XlsxReader;

/**
 * PRD-07: add or update many products from an Excel or CSV file.
 * A row whose SKU or barcode already exists updates that product; otherwise a new one is added.
 * Missing categories and subcategories are created; units must already exist.
 */
class ProductImportController extends Controller
{
    private const COLUMNS = [
        'name', 'sku', 'barcode', 'category', 'subcategory', 'brand', 'description', 'unit',
        'cost_price', 'sale_price', 'vat_percent', 'reorder_level', 'track_expiry',
    ];

    public function template()
    {
        $example = [
            'name' => 'Miniket Rice 5kg', 'sku' => '', 'barcode' => '', 'category' => 'Grocery', 'subcategory' => 'Rice',
            'brand' => 'ACI', 'description' => 'Premium miniket rice', 'unit' => 'pcs', 'cost_price' => 380,
            'sale_price' => 420, 'vat_percent' => 0, 'reorder_level' => 10, 'track_expiry' => 'no',
        ];
        $columns = [];
        foreach (self::COLUMNS as $c) {
            $columns[$c] = fn ($row) => $row[$c];
        }

        return ListsRecords::exportRows([$example], 'product-import-template', $columns, 'Product import template');
    }

    public function import(Request $request): JsonResponse
    {
        $request->validate([
            'file' => ['required', 'file', 'max:10240', 'mimes:csv,txt,xlsx'],
        ], ['file.mimes' => 'Please choose an Excel (.xlsx) or CSV file.']);

        $rows = $this->readRows($request->file('file')->getRealPath(), strtolower($request->file('file')->getClientOriginalExtension()));
        if (count($rows) === 0) {
            return response()->json(['message' => 'The file has no product rows under the header.'], 422);
        }
        if (count($rows) > 5000) {
            return response()->json(['message' => 'Please import at most 5000 products at a time.'], 422);
        }

        $canSeeCost = $request->user()->can('products.view_cost');
        $canChangePrice = $request->user()->can('products.change_price');
        $units = Unit::all();
        $created = 0;
        $updated = 0;
        $errors = [];

        foreach ($rows as $index => $row) {
            $line = $index + 2; // header is line 1
            $row = array_map(fn ($v) => is_string($v) ? trim($v) : $v, $row);
            $unit = $units->first(fn (Unit $u) => strcasecmp($u->short_name, (string) ($row['unit'] ?? '')) === 0 || strcasecmp($u->name, (string) ($row['unit'] ?? '')) === 0);
            $existing = null;
            if (! empty($row['sku'])) {
                $existing = Product::where('sku', $row['sku'])->first();
            }
            if (! $existing && ! empty($row['barcode'])) {
                $existing = Product::where('barcode', $row['barcode'])->first();
            }

            $validator = Validator::make($row + ['unit_found' => $unit?->id], [
                'name' => ['required', 'string', 'max:200'],
                'sku' => ['nullable', 'string', 'max:50', Rule::unique('products')->ignore($existing)],
                'barcode' => ['nullable', 'string', 'max:50', 'regex:/^[A-Za-z0-9\-]+$/', Rule::unique('products')->ignore($existing)],
                'category' => ['required', 'string', 'max:100'],
                'subcategory' => ['nullable', 'string', 'max:100'],
                'unit_found' => ['required'],
                'cost_price' => ['nullable', 'numeric', 'min:0'],
                'sale_price' => ['required', 'numeric', 'min:0'],
                'vat_percent' => ['nullable', 'numeric', 'between:0,100'],
                'reorder_level' => ['nullable', 'numeric', 'min:0'],
            ], ['unit_found.required' => 'Unit "'.($row['unit'] ?? '').'" was not found. Add it under Units first.']);

            if ($validator->fails()) {
                $errors[] = ['line' => $line, 'name' => $row['name'] ?? '', 'errors' => $validator->errors()->all()];

                continue;
            }

            DB::transaction(function () use ($row, $unit, $existing, $canSeeCost, $canChangePrice, &$created, &$updated) {
                $category = Category::firstOrCreate(['name' => $row['category']]);
                $subcategory = ! empty($row['subcategory'])
                    ? Subcategory::firstOrCreate(['category_id' => $category->id, 'name' => $row['subcategory']])
                    : null;
                $data = [
                    'name' => $row['name'],
                    'category_id' => $category->id,
                    'subcategory_id' => $subcategory?->id,
                    'brand' => $row['brand'] ?: null,
                    'description' => $row['description'] ?: null,
                    'unit_id' => $unit->id,
                    'vat_percent' => $row['vat_percent'] !== '' && $row['vat_percent'] !== null ? $row['vat_percent'] : 0,
                    'reorder_level' => $row['reorder_level'] !== '' && $row['reorder_level'] !== null ? $row['reorder_level'] : 0,
                    'track_expiry' => in_array(strtolower((string) $row['track_expiry']), ['1', 'yes', 'y', 'true'], true),
                ];
                if (! empty($row['sku'])) {
                    $data['sku'] = $row['sku'];
                }
                if (! empty($row['barcode'])) {
                    $data['barcode'] = $row['barcode'];
                }
                if ($canSeeCost && $row['cost_price'] !== '' && $row['cost_price'] !== null) {
                    $data['cost_price'] = $row['cost_price'];
                }
                if (! $existing || $canChangePrice) {
                    $data['sale_price'] = $row['sale_price'];
                }

                if ($existing) {
                    $existing->update($data);
                    $updated++;
                } else {
                    Product::create($data);
                    $created++;
                }
            });
        }

        Audit::log('products.imported', "Imported products: {$created} added, {$updated} updated, ".count($errors).' skipped');

        return response()->json([
            'message' => "{$created} products added, {$updated} updated".($errors ? ', '.count($errors).' rows skipped.' : '.'),
            'created' => $created,
            'updated' => $updated,
            'errors' => $errors,
        ]);
    }

    /** @return list<array<string, mixed>> rows keyed by the header names */
    private function readRows(string $path, string $extension): array
    {
        $raw = [];
        if ($extension === 'xlsx') {
            $reader = new XlsxReader;
            $reader->open($path);
            foreach ($reader->getSheetIterator() as $sheet) {
                foreach ($sheet->getRowIterator() as $row) {
                    $raw[] = array_map(fn ($v) => $v instanceof \DateTimeInterface ? $v->format('Y-m-d') : $v, $row->toArray());
                }
                break; // first sheet only
            }
            $reader->close();
        } else {
            $handle = fopen($path, 'r');
            $first = fgets($handle);
            $delimiter = substr_count((string) $first, ';') > substr_count((string) $first, ',') ? ';' : ',';
            rewind($handle);
            while (($line = fgetcsv($handle, null, $delimiter, '"', '')) !== false) {
                $raw[] = $line;
            }
            fclose($handle);
        }

        if (! $raw) {
            return [];
        }
        $header = array_map(fn ($h) => strtolower(str_replace([' ', '-'], '_', trim(preg_replace('/^\xEF\xBB\xBF/', '', (string) $h)))), array_shift($raw));
        $rows = [];
        foreach ($raw as $line) {
            if (count(array_filter($line, fn ($v) => $v !== null && $v !== '')) === 0) {
                continue;
            }
            $assoc = [];
            foreach (self::COLUMNS as $column) {
                $pos = array_search($column, $header, true);
                $assoc[$column] = $pos === false ? null : ($line[$pos] ?? null);
            }
            $rows[] = $assoc;
        }

        return $rows;
    }
}
