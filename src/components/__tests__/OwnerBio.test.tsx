import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { OwnerBio } from '../OwnerBio';

describe('OwnerBio', () => {
  it('renders nothing without a bio', () => {
    const { container } = render(<OwnerBio bio={null} />);
    expect(container).toBeEmptyDOMElement();
    const { container: blank } = render(<OwnerBio bio={'   '} />);
    expect(blank).toBeEmptyDOMElement();
  });

  it('shows the bio as plain text under "In their own words", keeping line breaks', () => {
    render(<OwnerBio bio={'Professor of finance.\nResearch interests include <b>banking</b>.'} />);
    expect(screen.getByText('In their own words')).toBeInTheDocument();
    const quote = screen.getByText(/Professor of finance\./);
    expect(quote.textContent).toBe('Professor of finance.\nResearch interests include <b>banking</b>.');
    expect(quote.querySelector('b')).toBeNull();
    expect(quote.className).toContain('whitespace-pre-line');
  });

  it('never shows more than 1000 characters', () => {
    render(<OwnerBio bio={'x'.repeat(1500)} />);
    expect(screen.getByText(/^x+$/).textContent).toHaveLength(1000);
  });
});
