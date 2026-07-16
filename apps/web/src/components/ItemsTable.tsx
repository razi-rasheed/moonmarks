import type { Item } from '@moonmarks/shared';
import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { useMemo } from 'react';

interface Props {
  items: Item[];
  onDelete: (id: string) => void;
}

export function ItemsTable({ items, onDelete }: Props) {
  const columns = useMemo<ColumnDef<Item>[]>(
    () => [
      { header: 'Title', accessorKey: 'title' },
      { header: 'Category', accessorKey: 'category' },
      { header: 'Value', accessorKey: 'value' },
      {
        id: 'actions',
        header: '',
        cell: ({ row }) => (
          <button type="button" onClick={() => onDelete(row.original.id)}>
            Delete
          </button>
        ),
      },
    ],
    [onDelete],
  );

  const table = useReactTable({ data: items, columns, getCoreRowModel: getCoreRowModel() });

  return (
    <table>
      <thead>
        {table.getHeaderGroups().map((hg) => (
          <tr key={hg.id}>
            {hg.headers.map((h) => (
              <th key={h.id}>
                {h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}
              </th>
            ))}
          </tr>
        ))}
      </thead>
      <tbody>
        {table.getRowModel().rows.map((row) => (
          <tr key={row.id}>
            {row.getVisibleCells().map((cell) => (
              <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
