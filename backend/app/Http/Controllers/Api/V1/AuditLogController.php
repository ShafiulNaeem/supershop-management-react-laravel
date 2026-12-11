<?php

namespace App\Http\Controllers\Api\V1;

use App\Concerns\ListsRecords;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;

/** AUTH-06: who changed prices, stock, waste, voided sales or permissions. */
class AuditLogController extends Controller
{
    use ListsRecords;

    private function list(Request $request): Builder
    {
        return $this->applyList(AuditLog::query()->with('user:id,name'), $request, [
            'search' => ['description', 'action', 'user.name'],
            'filters' => [
                'user_id' => 'exact',
                'action' => fn (Builder $q, $v) => $q->where('action', 'like', $v.'%'),
                'from' => fn (Builder $q, $v) => $q->whereDate('created_at', '>=', $v),
                'to' => fn (Builder $q, $v) => $q->whereDate('created_at', '<=', $v),
            ],
            'sorts' => ['created_at'],
            'default_sort' => '-created_at',
        ]);
    }

    public function index(Request $request)
    {
        return $this->paginateList($this->list($request)->orderByDesc('audit_logs.id'), $request);
    }

    public function export(Request $request)
    {
        return $this->exportCsv($this->list($request), 'activity-log', [
            'When' => fn (AuditLog $l) => $l->created_at,
            'Who' => fn (AuditLog $l) => $l->user?->name ?? 'System',
            'Action' => fn (AuditLog $l) => $l->action,
            'What happened' => fn (AuditLog $l) => $l->description,
            'IP' => fn (AuditLog $l) => $l->ip,
        ], 'Activity log');
    }
}
