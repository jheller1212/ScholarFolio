import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi } from 'vitest';

// A plain stub rather than vi.fn: a spy tracking a rejected promise reports it
// as an error even when the component catches it.
const { calls, stub } = vi.hoisted(() => {
  const calls: unknown[][] = [];
  const stub = { fail: null as Error | null };
  return { calls, stub };
});
vi.mock('../../../services/corrections/ownerApi', () => ({
  submitOwnerCorrection: (...args: unknown[]) => {
    calls.push(args);
    return stub.fail ? Promise.reject(stub.fail) : Promise.resolve();
  },
}));
vi.mock('../../../lib/supabase', () => ({ supabase: {} }));

import { SelfNamesPanel } from '../SelfNamesPanel';

const coAuthors = [
  { name: 'C Bazán', papers: 6 },
  { name: 'VJ Álvarez-Quiroz', papers: 5 },
];

describe('SelfNamesPanel', () => {
  beforeEach(() => { calls.length = 0; stub.fail = null; });

  it('marks a co-author as the owner and moves it to the marked list', async () => {
    const onChanged = vi.fn();
    render(<SelfNamesPanel authorId="tWKKd-IAAAAJ" coAuthors={coAuthors} initialMine={[]} onChanged={onChanged} />);
    fireEvent.click(screen.getAllByRole('button', { name: /This is me/ })[0]);
    await waitFor(() => expect(screen.getByText('Marked as you (1)')).toBeInTheDocument());
    expect(calls).toEqual([['tWKKd-IAAAAJ', 'self_name', 'C Bazán', false]]);
    expect(onChanged).toHaveBeenCalled();
    expect(screen.getAllByRole('button', { name: /This is me/ })).toHaveLength(1);
  });

  it('undoes a marked name', async () => {
    render(<SelfNamesPanel authorId="x" coAuthors={coAuthors} initialMine={['C Bazán']} onChanged={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Not me/ }));
    await waitFor(() => expect(screen.queryByText(/Marked as you/)).not.toBeInTheDocument());
    expect(calls).toEqual([['x', 'self_name', 'C Bazán', true]]);
  });

  it('shows the server error and keeps the list as it was', async () => {
    stub.fail = new Error('You can only correct a profile you have verified as yours.');
    render(<SelfNamesPanel authorId="x" coAuthors={coAuthors} initialMine={[]} onChanged={() => {}} />);
    fireEvent.click(screen.getAllByRole('button', { name: /This is me/ })[0]);
    await waitFor(() => expect(screen.getByText(/verified as yours/)).toBeInTheDocument());
    expect(screen.queryByText(/Marked as you/)).not.toBeInTheDocument();
  });
});
