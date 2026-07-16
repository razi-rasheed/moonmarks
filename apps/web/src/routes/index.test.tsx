import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../queries/items', () => ({
  useMe: () => ({ data: undefined, isLoading: false, isError: false }),
  useItems: () => ({ data: [], isLoading: false, isError: false }),
  useCreateItem: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteItem: () => ({ mutate: vi.fn(), isPending: false }),
}));

import { Route } from './index';

function wrap(ui: ReactNode) {
  const qc = new QueryClient();
  return <QueryClientProvider client={qc}>{ui}</QueryClientProvider>;
}

describe('dashboard route', () => {
  it('renders the app title', () => {
    const Dashboard = Route.options.component;
    if (!Dashboard) {
      throw new Error('dashboard route has no component');
    }
    render(wrap(<Dashboard />));
    expect(screen.getByRole('heading', { name: 'moonmarks' })).toBeInTheDocument();
  });
});
