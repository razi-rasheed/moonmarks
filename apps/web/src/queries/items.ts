import type { CreateItem, Item } from '@moonmarks/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { client } from '../api';

export const itemKeys = {
  all: ['items'] as const,
  me: ['me'] as const,
};

export function useMe() {
  return useQuery({
    queryKey: itemKeys.me,
    queryFn: async () => {
      const res = await client.api.me.$get();
      if (!res.ok) throw new Error('Failed to load identity');
      return res.json();
    },
  });
}

export function useItems() {
  return useQuery({
    queryKey: itemKeys.all,
    queryFn: async () => {
      const res = await client.api.items.$get();
      if (!res.ok) throw new Error('Failed to load items');
      return (await res.json()) as Item[];
    },
  });
}

export function useCreateItem() {
  return useMutation({
    mutationFn: async (input: CreateItem) => {
      const res = await client.api.items.$post({ json: input });
      if (!res.ok) throw new Error('Failed to create item');
      return (await res.json()) as Item;
    },
    // v5 (mid-2026): onMutate receives (variables, context) where context.client
    // is the QueryClient; the returned value arrives as `onMutateResult`.
    onMutate: async (input, context) => {
      await context.client.cancelQueries({ queryKey: itemKeys.all });
      const previous = context.client.getQueryData<Item[]>(itemKeys.all) ?? [];
      const optimistic: Item = {
        id: `optimistic-${previous.length}`,
        createdAt: 0,
        ...input,
      };
      context.client.setQueryData<Item[]>(itemKeys.all, [...previous, optimistic]);
      return { previous };
    },
    onError: (_err, _input, onMutateResult, context) => {
      if (onMutateResult?.previous) {
        context.client.setQueryData(itemKeys.all, onMutateResult.previous);
      }
    },
    onSettled: (_data, _err, _input, _res, context) =>
      context.client.invalidateQueries({ queryKey: itemKeys.all }),
  });
}

export function useDeleteItem() {
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await client.api.items[':id'].$delete({ param: { id } });
      if (!res.ok) throw new Error('Failed to delete item');
      return (await res.json()) as { id: string };
    },
    onMutate: async (id, context) => {
      await context.client.cancelQueries({ queryKey: itemKeys.all });
      const previous = context.client.getQueryData<Item[]>(itemKeys.all) ?? [];
      context.client.setQueryData<Item[]>(
        itemKeys.all,
        previous.filter((i) => i.id !== id),
      );
      return { previous };
    },
    onError: (_err, _id, onMutateResult, context) => {
      if (onMutateResult?.previous) {
        context.client.setQueryData(itemKeys.all, onMutateResult.previous);
      }
    },
    onSettled: (_data, _err, _id, _res, context) =>
      context.client.invalidateQueries({ queryKey: itemKeys.all }),
  });
}
