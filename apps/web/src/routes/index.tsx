import { createFileRoute } from '@tanstack/react-router';
import { CategoryChart } from '../components/CategoryChart';
import { ItemForm } from '../components/ItemForm';
import { ItemsTable } from '../components/ItemsTable';
import { ThemeToggle } from '../components/ThemeToggle';
import { useDeleteItem, useItems, useMe } from '../queries/items';

export const Route = createFileRoute('/')({ component: Dashboard });

function Dashboard() {
  const me = useMe();
  const items = useItems();
  const del = useDeleteItem();

  return (
    <main style={{ padding: 'var(--space-6)', display: 'grid', gap: 'var(--space-6)' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1>moonmarks</h1>
          {me.data && <p>Signed in as {me.data.email}</p>}
        </div>
        <ThemeToggle />
      </header>

      <ItemForm />

      {items.isLoading && <p>Loading…</p>}
      {items.isError && <p role="alert">Failed to load items.</p>}
      {items.data && (
        <>
          <CategoryChart items={items.data} />
          <ItemsTable items={items.data} onDelete={(id) => del.mutate(id)} />
        </>
      )}
    </main>
  );
}
