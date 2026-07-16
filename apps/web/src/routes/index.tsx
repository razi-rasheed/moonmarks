import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/')({ component: Dashboard });

function Dashboard() {
  return (
    <main style={{ padding: 'var(--space-6)' }}>
      <h1>moonmarks</h1>
    </main>
  );
}
