import { Pagination } from './Pagination';
import { getErrorMessage } from '../utils/errors';

export function DataTable({
  columns,
  rows = [],
  loading = false,
  error = null,
  emptyMessage = 'No records found.',
  emptyAction = null,
  onRowClick = null,
  pagination = null,
  rowKey = 'id',
}) {
  const colSpan = columns.length;

  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-left text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            <tr>
              {columns.map((col) => (
                <th key={col.key} className={`whitespace-nowrap px-4 py-3 ${col.headerClassName || ''}`}>
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-900">
            {loading ? (
              Array.from({ length: 5 }).map((_, idx) => (
                <tr key={`skeleton-${idx}`}>
                  {columns.map((col) => (
                    <td key={col.key} className="px-4 py-3.5">
                      <div className="h-4 w-full max-w-[140px] animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
                    </td>
                  ))}
                </tr>
              ))
            ) : error ? (
              <tr>
                <td colSpan={colSpan} className="px-4 py-8 text-center text-sm text-red-600 dark:text-red-400">
                  {typeof error === 'string' ? error : getErrorMessage(error)}
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={colSpan} className="px-4 py-10 text-center">
                  <p className="text-sm text-slate-500 dark:text-slate-400">{emptyMessage}</p>
                  {emptyAction && <div className="mt-3">{emptyAction}</div>}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr
                  key={row[rowKey]}
                  onClick={
                    onRowClick
                      ? (e) => {
                          if (e.target.closest('button, a, input, select, [data-stop-row-click="true"]')) return;
                          onRowClick(row);
                        }
                      : undefined
                  }
                  className={onRowClick ? 'cursor-pointer transition hover:bg-slate-50 dark:hover:bg-slate-800/50' : ''}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      data-stop-row-click={col.isAction ? 'true' : undefined}
                      className={`whitespace-nowrap px-4 py-3 text-slate-700 dark:text-slate-300 ${col.className || ''}`}
                    >
                      {col.render ? col.render(row) : row[col.key] ?? '-'}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {pagination && !loading && !error && pagination.total > 0 && (
        <Pagination
          page={pagination.page}
          limit={pagination.limit}
          total={pagination.total}
          onPageChange={pagination.onPageChange}
        />
      )}
    </div>
  );
}
