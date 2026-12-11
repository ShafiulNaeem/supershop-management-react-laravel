<?php

namespace App\Concerns;

use App\Models\ExportFile;
use App\Models\Setting;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Mpdf\Mpdf;
use OpenSpout\Common\Entity\Row;
use OpenSpout\Common\Entity\Style\Style;
use OpenSpout\Writer\XLSX\Writer as XlsxWriter;

/**
 * Shared list behaviour for every module (SRS CMN-01..04):
 * search, filters, sorting, pagination and CSV export over the same query.
 *
 * A controller describes its list with:
 *   search:  columns, or "relation.column", matched with LIKE
 *   filters: query parameter => 'exact' | 'bool' | callable(Builder, value)
 *   sorts:   allowed sort columns; "-name" sorts descending
 *   default_sort
 */
trait ListsRecords
{
    /** @param  array{search?: list<string>, filters?: array<string, mixed>, sorts?: list<string>, default_sort?: string}  $config */
    protected function applyList(Builder $query, Request $request, array $config): Builder
    {
        $term = trim((string) $request->query('search', ''));
        if ($term !== '' && ! empty($config['search'])) {
            // % and _ typed by the user act as wildcards: harmless, and escaping differs between SQLite and MySQL.
            $like = '%'.$term.'%';
            $query->where(function (Builder $q) use ($config, $like) {
                foreach ($config['search'] as $column) {
                    if (str_contains($column, '.')) {
                        [$relation, $field] = explode('.', $column, 2);
                        $q->orWhereHas($relation, fn (Builder $r) => $r->where($field, 'like', $like));
                    } else {
                        $q->orWhere($q->getModel()->qualifyColumn($column), 'like', $like);
                    }
                }
            });
        }

        foreach ($config['filters'] ?? [] as $param => $type) {
            $value = $request->query($param);
            if ($value === null || $value === '') {
                continue;
            }
            if (is_callable($type)) {
                $type($query, $value);
            } elseif ($type === 'bool') {
                $query->where($param, filter_var($value, FILTER_VALIDATE_BOOLEAN));
            } else {
                $query->where($param, $value);
            }
        }

        $sort = (string) $request->query('sort', $config['default_sort'] ?? 'id');
        $column = ltrim($sort, '-');
        if (! in_array($column, $config['sorts'] ?? ['id'], true)) {
            $sort = $config['default_sort'] ?? '-id';
            $column = ltrim($sort, '-');
        }
        // Aggregates such as products_count are aliases, not table columns, so only real columns are qualified.
        $orderColumn = str_ends_with($column, '_count') ? $column : $query->getModel()->qualifyColumn($column);
        $query->orderBy($orderColumn, str_starts_with($sort, '-') ? 'desc' : 'asc');

        return $query;
    }

    /** Totals over every row the current search and filters match (not just this page). */
    protected function listSummary(Builder $listQuery, string $selectRaw): array
    {
        $model = $listQuery->getModel();
        $ids = (clone $listQuery)->reorder()->select($model->qualifyColumn('id'));

        return (array) $model->newQuery()->toBase()->whereIn($model->qualifyColumn('id'), $ids)->selectRaw($selectRaw)->first();
    }

    /** A page plus its summary, in the shape the frontend list expects. */
    protected function paginateWithSummary(Builder $listQuery, Request $request, string $selectRaw)
    {
        $summary = $this->listSummary($listQuery, $selectRaw);

        return response()->json($this->paginateList($listQuery, $request)->toArray() + ['summary' => $summary]);
    }

    protected function paginateList(Builder $query, Request $request): LengthAwarePaginator
    {
        $perPage = (int) $request->query('per_page', 25);
        if (! in_array($perPage, [10, 25, 50, 100], true)) {
            $perPage = 25;
        }

        return $query->paginate($perPage)->withQueryString();
    }

    /**
     * Export every row matching the current search and filters (SRS CMN-04).
     * ?format=xlsx (default) | pdf | csv. The file is stored on the server; the answer carries its link.
     *
     * @param  array<string, callable(mixed): mixed>  $columns  header => value getter
     */
    protected function exportCsv(Builder $query, string $name, array $columns, ?string $title = null): JsonResponse
    {
        return static::exportRows($query->lazy(500), $name, $columns, $title ?? ucfirst(str_replace('-', ' ', $name)));
    }

    /**
     * Write the export file into storage/app/exports and answer with a signed download link (CMN-03).
     * The browser then downloads the stored file; the file is also listed under "Recent downloads".
     *
     * @param  iterable<mixed>  $rows
     * @param  array<string, callable(mixed): mixed>  $columns
     */
    public static function exportRows(iterable $rows, string $name, array $columns, string $title, array $summary = []): JsonResponse
    {
        $format = request()->query('format', request()->input('format', 'xlsx'));
        $format = in_array($format, ['csv', 'xlsx', 'pdf'], true) ? $format : 'xlsx';
        $fileName = $name.'-'.now()->format('Y-m-d-His').'.'.$format;
        $relative = 'exports/'.(auth()->id() ?? 'system').'/'.Str::uuid().'/'.$fileName;
        $path = Storage::disk('local')->path($relative);
        File::ensureDirectoryExists(dirname($path));

        $count = 0;
        $values = function () use ($rows, $columns, &$count) {
            foreach ($rows as $row) {
                $count++;
                yield array_map(fn ($get) => $get($row), array_values($columns));
            }
        };

        match ($format) {
            'xlsx' => static::writeXlsx($path, $columns, $values(), $summary),
            'pdf' => static::writePdf($path, $columns, $values(), $summary, $title),
            default => static::writeCsv($path, $columns, $values(), $summary),
        };

        $file = ExportFile::create([
            'user_id' => auth()->id(),
            'title' => mb_substr($title, 0, 200),
            'file_name' => $fileName,
            'format' => $format,
            'path' => $relative,
            'size' => filesize($path) ?: 0,
            'rows' => $count,
        ]);

        return response()->json([
            'message' => "Your file is ready ({$count} rows).",
            'data' => $file->present(),
        ], 201);
    }

    private static function writeXlsx(string $path, array $columns, iterable $values, array $summary): void
    {
        $writer = new XlsxWriter;
        $writer->openToFile($path);
        $writer->addRow(Row::fromValuesWithStyle(array_keys($columns), (new Style)->withFontBold(true)));
        foreach ($values as $line) {
            $writer->addRow(Row::fromValues(array_map(static::cell(...), $line)));
        }
        foreach ($summary as $label => $value) {
            $writer->addRow(Row::fromValuesWithStyle([$label, static::cell($value)], (new Style)->withFontBold(true)));
        }
        $writer->close();
    }

    private static function writeCsv(string $path, array $columns, iterable $values, array $summary): void
    {
        $out = fopen($path, 'w');
        fwrite($out, "\xEF\xBB\xBF"); // so Excel shows Bangla text
        fputcsv($out, array_keys($columns), escape: '');
        foreach ($values as $line) {
            fputcsv($out, array_map(static::cell(...), $line), escape: '');
        }
        foreach ($summary as $label => $value) {
            fputcsv($out, [$label, static::cell($value)], escape: '');
        }
        fclose($out);
    }

    /** PDF with FreeSerif, which carries Bangla glyphs. */
    private static function writePdf(string $path, array $columns, iterable $values, array $summary, string $title): void
    {
        $company = Setting::get('company', 'name', config('app.name'));
        $e = fn ($v) => htmlspecialchars((string) $v, ENT_QUOTES, 'UTF-8');
        $html = '<style>body{font-family:freeserif;font-size:9pt}table{width:100%;border-collapse:collapse}'
            .'th{background:#0f766e;color:#fff;text-align:left;padding:4px}td{border-bottom:1px solid #ddd;padding:3px 4px}'
            .'h2{margin:0}.muted{color:#666}</style>';
        $html .= '<h2>'.$e($company).'</h2><div class="muted">'.$e($title).' &middot; '.now()->format('d M Y, h:i A').'</div><br>';
        $html .= '<table><thead><tr>'.implode('', array_map(fn ($h) => '<th>'.$e($h).'</th>', array_keys($columns))).'</tr></thead><tbody>';
        $count = 0;
        foreach ($values as $line) {
            if (++$count > 5000) {
                $html .= '<tr><td colspan="'.count($columns).'">Only the first 5000 rows are shown. Use Excel or CSV for the full list.</td></tr>';
                break;
            }
            $html .= '<tr>'.implode('', array_map(fn ($v) => '<td>'.$e(static::cell($v)).'</td>', $line)).'</tr>';
        }
        $html .= '</tbody></table>';
        if ($summary) {
            $html .= '<br><table>'.implode('', array_map(fn ($k, $v) => '<tr><td><b>'.$e($k).'</b></td><td><b>'.$e(static::cell($v)).'</b></td></tr>', array_keys($summary), $summary)).'</table>';
        }
        File::ensureDirectoryExists(storage_path('app/mpdf'));
        $mpdf = new Mpdf([
            'mode' => 'utf-8', 'format' => count($columns) > 6 ? 'A4-L' : 'A4',
            'tempDir' => storage_path('app/mpdf'), 'default_font' => 'freeserif',
            'autoScriptToLang' => true, 'autoLangToFont' => true,
            'margin_left' => 10, 'margin_right' => 10, 'margin_top' => 10, 'margin_bottom' => 12,
        ]);
        $mpdf->setFooter('{PAGENO} / {nbpg}');
        $mpdf->WriteHTML($html);
        $mpdf->Output($path, 'F');
    }

    private static function cell(mixed $value): string|int|float|null
    {
        return match (true) {
            is_bool($value) => $value ? 'Yes' : 'No',
            $value instanceof \DateTimeInterface => $value->format('Y-m-d H:i'),
            is_int($value), is_float($value), is_string($value), $value === null => $value,
            default => (string) $value,
        };
    }
}
