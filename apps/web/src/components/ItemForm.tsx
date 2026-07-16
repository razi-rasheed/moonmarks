import { CreateItemSchema } from '@moonmarks/shared';
import { Field } from '@moonmarks/ui';
import { type FormEvent, useState } from 'react';
import { useCreateItem } from '../queries/items';

export function ItemForm() {
  const { mutate, isPending } = useCreateItem();
  const [error, setError] = useState<string | null>(null);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const parsed = CreateItemSchema.safeParse({
      title: String(form.get('title') ?? ''),
      category: String(form.get('category') ?? ''),
      value: Number(form.get('value') ?? 0),
    });
    if (!parsed.success) {
      setError('Please fill in all fields with a non-negative value.');
      return;
    }
    setError(null);
    mutate(parsed.data);
    e.currentTarget.reset();
  }

  return (
    <form onSubmit={onSubmit}>
      <Field.Root>
        <Field.Label htmlFor="title">Title</Field.Label>
        <Field.Control id="title" name="title" required />
      </Field.Root>
      <Field.Root>
        <Field.Label htmlFor="category">Category</Field.Label>
        <Field.Control id="category" name="category" required />
      </Field.Root>
      <Field.Root>
        <Field.Label htmlFor="value">Value</Field.Label>
        <Field.Control id="value" name="value" type="number" defaultValue={0} min={0} />
      </Field.Root>
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={isPending}>
        Add item
      </button>
    </form>
  );
}
