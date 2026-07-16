import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Route } from './index';

describe('dashboard route', () => {
  it('renders the app title', () => {
    const Dashboard = Route.options.component!;
    render(<Dashboard />);
    expect(screen.getByRole('heading', { name: 'moonmarks' })).toBeInTheDocument();
  });
});
