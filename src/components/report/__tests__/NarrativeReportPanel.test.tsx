import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NarrativeReportPanel } from '../../NarrativeReportPanel';

vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('../../../services/reports', () => ({ submitProfileReport: vi.fn() }));

describe('NarrativeReportPanel', () => {
  it('accepts reports up to the 2000 characters the server allows', () => {
    render(<NarrativeReportPanel authorName="Ciro Eduardo Bazán Navarro" onClose={() => {}} />);
    const box = screen.getByLabelText('Describe the error') as HTMLTextAreaElement;
    expect(box.maxLength).toBe(2000);
  });
});
