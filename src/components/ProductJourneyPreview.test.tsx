import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ProductJourneyPreview from './ProductJourneyPreview';

const analytics = vi.hoisted(() => vi.fn());
vi.mock('@/lib/plausible', () => ({ plausibleEvent: analytics }));

beforeEach(() => analytics.mockClear());

function renderPreview() {
  return render(<MemoryRouter><ProductJourneyPreview /></MemoryRouter>);
}

describe('isolated public product example', () => {
  it('lets a visitor complete and reset an example without creating a product value event', () => {
    renderPreview();
    expect(screen.getByText('Exempeldata')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Markera klart' }));
    expect(screen.getByRole('button', { name: 'Klart i exemplet' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('Inget har sparats i en egen odling');
    expect(analytics).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Börja om produktvisningen' }));
    expect(screen.getByRole('button', { name: 'Markera klart' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('connects the example harvest to the real public planning tool and marks interaction as demo', () => {
    renderPreview();
    fireEvent.click(screen.getByRole('button', { name: 'Se skörden' }));
    expect(screen.getByRole('tab', { name: '3. Skörd' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: '3. Skörd' })).toHaveFocus();
    expect(screen.getByRole('heading', { name: 'Ge plantorna mer plats' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Skapa min såkalender' })).toHaveAttribute('href', '/sakalender?via=produktvisning');
    expect(analytics).toHaveBeenCalledExactlyOnceWith('Product Demo Step Viewed', { demo_step: 'learn', interaction: 'button' });
    fireEvent.click(screen.getByRole('button', { name: 'Börja om produktvisningen' }));
    expect(screen.getByRole('tab', { name: '2. Följ' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: 'Markera klart' })).toBeVisible();
  });
});
