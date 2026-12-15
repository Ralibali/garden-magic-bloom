import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import CalendarSeasonPlanner from '@/components/calendar/CalendarSeasonPlanner';
import type { SeasonPlanItem } from '@/lib/gardenCalendar';

function open(initialYear?: number) {
  const onCreate = vi.fn(async (items: SeasonPlanItem[]) => items.length);
  render(<CalendarSeasonPlanner open onOpenChange={() => {}} zone={3} today="2026-12-14" initialYear={initialYear}
    suggestedCrops={['Potatis']} existingKeys={new Set()} onCreate={onCreate} />);
  return { dialog: screen.getByRole('dialog'), onCreate };
}

describe('season planner in December', () => {
  it('names the year it plans for, in the summary, the months and the button', async () => {
    const { dialog, onCreate } = open();
    expect(within(dialog).getByRole('button', { name: '2027' })).toHaveAttribute('aria-pressed', 'true');
    expect(dialog).toHaveTextContent('nya påminnelser för säsong 2027');
    expect(within(dialog).getByText('maj 2027')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /^Lägg in \d+ påminnelser för 2027$/ }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledOnce());
    expect(onCreate.mock.calls[0][0].every(item => item.date.startsWith('2027-'))).toBe(true);
  });

  it('says that 2026 is over instead of saving 2027 dates under the 2026 choice', () => {
    const { dialog, onCreate } = open(2026);
    expect(within(dialog).getByRole('button', { name: '2026' })).toHaveAttribute('aria-pressed', 'true');
    expect(dialog).toHaveTextContent('Säsong 2026 är redan förbi för de valda grödorna');
    expect(within(dialog).getByRole('button', { name: /^Lägg in/ })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Planera 2027 i stället' }));
    expect(within(dialog).getByRole('button', { name: '2027' })).toHaveAttribute('aria-pressed', 'true');
    expect(dialog).toHaveTextContent('för säsong 2027');
    expect(onCreate).not.toHaveBeenCalled();
  });
});
