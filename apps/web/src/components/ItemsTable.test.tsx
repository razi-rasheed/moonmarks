import type { Item } from '@moonmarks/shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ItemsTable } from './ItemsTable';

const rows: Item[] = [
  { id: 'a', title: 'Tycho', category: 'crater', value: 85, createdAt: 1 },
  { id: 'b', title: 'Mare', category: 'mare', value: 40, createdAt: 2 },
];

describe('ItemsTable', () => {
  it('renders a row per item', () => {
    render(<ItemsTable items={rows} onDelete={vi.fn()} />);
    expect(screen.getByText('Tycho')).toBeInTheDocument();
    expect(screen.getByText('Mare')).toBeInTheDocument();
  });

  it('calls onDelete with the row id', async () => {
    const onDelete = vi.fn();
    render(<ItemsTable items={rows} onDelete={onDelete} />);
    const [firstDeleteButton] = screen.getAllByRole('button', { name: /delete/i });
    if (!firstDeleteButton) {
      throw new Error('expected at least one delete button to be rendered');
    }
    await userEvent.click(firstDeleteButton);
    expect(onDelete).toHaveBeenCalledWith('a');
  });
});
