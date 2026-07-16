import type { Item } from '@moonmarks/shared';
import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import '../styles/chart.css';

export function CategoryChart({ items }: { items: Item[] }) {
  const data = useMemo(() => {
    const totals = new Map<string, number>();
    for (const it of items) totals.set(it.category, (totals.get(it.category) ?? 0) + it.value);
    return [...totals].map(([category, total]) => ({ category, total }));
  }, [items]);

  return (
    <div className="chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
          <XAxis dataKey="category" />
          <YAxis width="auto" />
          <Tooltip />
          <Bar dataKey="total" fill="var(--chart-1)" radius={4} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
