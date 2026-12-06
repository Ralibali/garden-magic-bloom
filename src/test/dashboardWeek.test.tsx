import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import DashboardWeek from '@/components/dashboard/DashboardWeek';

const props = {
  today: '2027-01-01', zone: 3, sowings: [], harvests: [],
  reminders: [{ id: '1', title: 'Vattna basilikan', date: '2026-12-30' }],
};
function show(changes: Partial<Parameters<typeof DashboardWeek>[0]> = {}) {
  render(<MemoryRouter><DashboardWeek {...props} {...changes} /></MemoryRouter>);
}
afterEach(cleanup);
describe('dashboard week', () => {
  it('uses the selected date, even across the year boundary', () => {
    show();
    expect(screen.getByRole('button', { name: 'fredag 1 januari' })).toHaveAttribute('aria-current', 'date');
    expect(screen.queryByText('Vattna basilikan')).not.toBeInTheDocument();
    const wed = screen.getByRole('button', { name: 'onsdag 30 december' });
    fireEvent.click(wed);
    expect(wed).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Vattna basilikan')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Öppna hela kalendern' })).toHaveAttribute('href', '/app/calendar');
  });
  it('describes an empty day after successful reads', () => {
    show();
    expect(screen.getByText('Inget inlagt den här dagen.')).toBeVisible();
  });
  it('does not claim a day is empty when the request failed', () => {
    show({ error: true });
    expect(screen.getByText('Veckans händelser kunde inte hämtas.')).toBeVisible();
    expect(screen.queryByText('Inget inlagt den här dagen.')).not.toBeInTheDocument();
  });
});
