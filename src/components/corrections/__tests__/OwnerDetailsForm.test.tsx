import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { OwnerDetailsForm } from '../OwnerDetailsForm';

const submitOwnerBio = vi.fn<(authorId: string, bio: string) => Promise<string | null>>();
const submitOwnerCorrection = vi.fn<(authorId: string, field: string, value: string) => Promise<void>>();

vi.mock('../../../services/corrections/ownerApi', () => ({
  submitOwnerBio: (authorId: string, bio: string) => submitOwnerBio(authorId, bio),
  submitOwnerCorrection: (authorId: string, field: string, value: string) => submitOwnerCorrection(authorId, field, value),
}));

const current = { name: 'Ciro Eduardo Bazán Navarro', affiliation: 'Universidad', bio: 'Old bio.\nSecond line.' };

describe('OwnerDetailsForm bio', () => {
  beforeEach(() => {
    submitOwnerBio.mockReset().mockResolvedValue('stored');
    submitOwnerCorrection.mockReset().mockResolvedValue(undefined);
  });

  it('prefills the current bio with a 1000-character limit', () => {
    render(<OwnerDetailsForm authorId="tWKKd-IAAAAJ" current={current} onSaved={() => {}} />);
    const box = screen.getByLabelText(/Bio/) as HTMLTextAreaElement;
    expect(box.value).toBe('Old bio.\nSecond line.');
    expect(box.maxLength).toBe(1000);
    expect(screen.getByText(`${current.bio.length}/1000`)).toBeInTheDocument();
  });

  it('saves an edited bio through the owner API', async () => {
    const onSaved = vi.fn();
    render(<OwnerDetailsForm authorId="tWKKd-IAAAAJ" current={current} onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText(/Bio/), { target: { value: 'New bio.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save details' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(submitOwnerBio).toHaveBeenCalledWith('tWKKd-IAAAAJ', 'New bio.');
    expect(submitOwnerCorrection).not.toHaveBeenCalled();
  });

  it('can clear the bio', async () => {
    const onSaved = vi.fn();
    render(<OwnerDetailsForm authorId="tWKKd-IAAAAJ" current={current} onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText(/Bio/), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save details' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(submitOwnerBio).toHaveBeenCalledWith('tWKKd-IAAAAJ', '');
  });

  it('does not resend an unchanged bio when another field changes', async () => {
    const onSaved = vi.fn();
    render(<OwnerDetailsForm authorId="tWKKd-IAAAAJ" current={current} onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText('Title / position'), { target: { value: 'Profesor' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save details' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(submitOwnerCorrection).toHaveBeenCalledWith('tWKKd-IAAAAJ', 'title', 'Profesor');
    expect(submitOwnerBio).not.toHaveBeenCalled();
  });

  it('asks for a change when nothing changed', () => {
    render(<OwnerDetailsForm authorId="tWKKd-IAAAAJ" current={current} onSaved={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save details' }));
    expect(screen.getByText('Change at least one field.')).toBeInTheDocument();
    expect(submitOwnerBio).not.toHaveBeenCalled();
  });
});
