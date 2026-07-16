import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const create = vi.fn();
vi.mock('../queries/items', () => ({
  useCreateItem: () => ({ mutate: create, isPending: false }),
}));

import { ItemForm } from './ItemForm';

function wrap(ui: ReactNode) {
  const qc = new QueryClient();
  return <QueryClientProvider client={qc}>{ui}</QueryClientProvider>;
}

beforeEach(() => create.mockReset());

describe('ItemForm', () => {
  it('submits a valid item', async () => {
    render(wrap(<ItemForm />));
    await userEvent.type(screen.getByLabelText(/title/i), 'Moon');
    await userEvent.type(screen.getByLabelText(/category/i), 'space');
    await userEvent.clear(screen.getByLabelText(/value/i));
    await userEvent.type(screen.getByLabelText(/value/i), '7');
    await userEvent.click(screen.getByRole('button', { name: /add item/i }));
    expect(create).toHaveBeenCalledWith({ title: 'Moon', category: 'space', value: 7 });
  });

  it('does not submit an invalid (empty title) item', async () => {
    render(wrap(<ItemForm />));
    await userEvent.type(screen.getByLabelText(/category/i), 'space');
    await userEvent.click(screen.getByRole('button', { name: /add item/i }));
    expect(create).not.toHaveBeenCalled();
  });
});
