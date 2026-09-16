'use client';

import React from 'react';

export interface Column<T = Record<string, any>> {
  key: string;
  label: string;
  className?: string;
  render?: (value: any, row: T, index: number) => React.ReactNode;
}

export interface DataTableProps<T = Record<string, any>> {
  columns: Column<T>[] | Array<{ key: string; label: string; className?: string }>;
  data: T[];
  onRowClick?: (row: T) => void;
  renderCell?: (key: string, value: any, row: T) => React.ReactNode;
  className?: string;
  emptyMessage?: string;
}

export default function DataTable<T = Record<string, any>>({
  columns,
  data,
  onRowClick,
  renderCell,
  className = '',
  emptyMessage = 'No records found',
}: DataTableProps) {
  return (
    <div
      className={`w-full overflow-x-auto rounded-lg border border-gray-200 bg-white ${className}`.trim()}
    >
      <table className="w-full border-separate border-spacing-0 text-left">
        <thead className="bg-gray-50">
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={`border-b border-gray-200 px-4 py-3 text-xs font-semibold uppercase tracking-wider text-gray-500 ${
                  column.className ?? ''
                }`}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="bg-white">
          {data.length === 0 ? (
            <tr>
              <td
                colSpan={columns.length}
                className="border-b border-gray-200 px-4 py-8 text-center text-sm text-gray-500"
              >
                {emptyMessage}
              </td>
            </tr>
          ) : (
            data.map((row, rowIndex) => (
              <tr
                key={row.id ?? rowIndex}
                onClick={() => onRowClick?.(row)}
                className={`transition duration-150 ease-in-out hover:bg-gray-50 ${
                  onRowClick ? 'cursor-pointer' : ''
                }`}
              >
                {columns.map((column) => {
                  let content: React.ReactNode;

                  if (renderCell) {
                    const custom = renderCell(column.key, row[column.key], row);
                    content =
                      custom !== undefined
                        ? custom
                        : row[column.key] !== undefined && row[column.key] !== null
                        ? String(row[column.key])
                        : '—';
                  } else if ((column as Column).render) {
                    content = (column as Column).render!(row[column.key], row, rowIndex);
                  } else {
                    const val = row[column.key];
                    content = val !== undefined && val !== null ? String(val) : '—';
                  }

                  return (
                    <td
                      key={column.key}
                      className={`border-b border-gray-200 px-4 py-3.5 text-sm text-gray-700 ${
                        column.className ?? ''
                      }`}
                    >
                      {content}
                    </td>
                  );
                })}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export { DataTable };
