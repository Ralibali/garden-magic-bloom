import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { navigationForIntent } from '@/lib/productIntent';
import Beds from '@/pages/Beds';

const mocks = vi.hoisted(() => ({
  user: { id: 'alice', subscription_status: 'free' },
  native: false, read: vi.fn(), create: vi.fn(), activity: vi.fn(), toast: vi.fn(),
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock('@/lib/native', () => ({ isNativeApp: () => mocks.native }));
vi.mock('@/lib/api', () => ({ api: { getBeds: mocks.read, createBed: mocks.create, getSeasonSummaries: async () => [] } }));
vi.mock('@/lib/analytics', () => ({ recordProductActivity: mocks.activity }));
vi.mock('@/hooks/use-toast', () => ({ toast: mocks.toast }));
vi.mock('@/components/garden/GardenPlanner', () => ({ default: () => null }));
vi.mock('@/components/garden/GardenCareManager', () => ({ default: () => null }));
vi.mock('@/lib/gardenCare', () => ({ gardenCareEnabled: false }));

const bed = { length: 115.3, width: 75.3, depth: 19.5, layers: 2, beds: 3 };
type Row = { id: string; user_id: string; name: string; description?: string };
let rows: Row[];
beforeEach(() => {
  vi.resetAllMocks();
  mocks.user = { id: 'alice', subscription_status: 'free' };
  rows = [];
  mocks.native = false;
  mocks.read.mockImplementation(async () => [...rows]);
  mocks.create.mockImplementation(async (draft, user_id) => {
    const row = { ...draft, user_id, id: 'new-' + rows.length };
    rows.push(row);
    return row;
  });
});
afterEach(cleanup);

function show(own = 0, beds = 3) {
  for (let n = 0; n < own; n++) rows.push({ id: String(n), user_id: 'alice', name: 'Plats ' + n });
  const { state } = navigationForIntent({ kind: 'plan-beds', returnTo: '/app/beds', bed: { ...bed, beds } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const app = () => <QueryClientProvider client={client}><MemoryRouter initialEntries={[{ pathname: '/app/beds', state }]}><Beds /></MemoryRouter></QueryClientProvider>;
  const view = render(app());
  return () => view.rerender(app());
}
const dialog = () => within(screen.getByRole('dialog'));
const split = () => dialog().getByRole('radio', { name: /Var för sig/ });
const save = () => dialog().getByRole('button', { name: /Skapa odlingsplats|Spara bädd/ });
const name = () => dialog().getByLabelText('Odlingsplatsens namn');
async function chooseSeparate() {
  await waitFor(() => expect(split()).toBeEnabled());
  fireEvent.click(split());
}

it('sparar tre egna platser med varsitt namn och kvitto även med en delad plats', async () => {
  rows.push({ id: 'shared', user_id: 'bob', name: 'Delad' });
  show();
  await chooseSeparate();
  for (let n = 1; n <= 3; n++) {
    await waitFor(() => expect(name()).toHaveValue('Pallkrage ' + n));
    expect(mocks.create).toHaveBeenCalledTimes(n - 1);
    fireEvent.change(name(), { target: { value: 'Låda ' + n } });
    fireEvent.click(save());
    await waitFor(() => expect(mocks.activity).toHaveBeenCalledTimes(n));
    expect(mocks.create).toHaveBeenNthCalledWith(n, {
      name: 'Låda ' + n, description: expect.stringMatching(/1 bädd à 115,3 × 75,3 cm.*338,6 liter/),
    }, 'alice');
  }
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(rows).toHaveLength(4);
});

it.each([0, 2])('har en gemensam plats som förval med %i egna platser', async own => {
  show(own);
  await waitFor(() => expect(save()).toBeEnabled());
  expect(dialog().getByRole('radio', { name: /Tillsammans/ })).toBeChecked();
  if (own === 2) {
    expect(split()).toBeDisabled();
    expect(dialog().getByText(/1 av tre gratisplatser kvar/)).toBeVisible();
  }
  expect(mocks.create).not.toHaveBeenCalled();
  fireEvent.click(save());
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(mocks.create).toHaveBeenCalledOnce();
  expect(rows.at(-1)).toMatchObject({ name: 'Pallkragar (3 bäddar)', description: expect.stringMatching(/3 bäddar.*1\s015,8 liter/) });
});

it.each([false, true])('stoppar vid tre egna platser och erbjuder Plus endast på webben (native %s)', async native => {
  mocks.native = native;
  show(3);
  expect(await screen.findByText(/Gratisgränsen är nådd/)).toBeVisible();
  expect(split()).toBeDisabled();
  expect(save()).toBeDisabled();
  expect(!!dialog().queryByRole('button', { name: 'Visa Plus' })).toBe(!native);
  fireEvent.click(save());
  expect(mocks.create).not.toHaveBeenCalled();
});

it('låter Plus spara flera platser över gratisgränsen och följer ett avbrott', async () => {
  mocks.user.subscription_status = 'premium';
  show(3);
  await chooseSeparate();
  fireEvent.click(save());
  await waitFor(() => expect(name()).toHaveValue('Pallkrage 2'));
  fireEvent.click(dialog().getByRole('button', { name: /^Avbryt/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Ny plats' }));
  expect(name()).toHaveValue('');
  expect(dialog().queryByRole('radio')).toBeNull();
  expect(rows).toHaveLength(4);
  expect(mocks.create).toHaveBeenCalledOnce();
});

it('behåller en ensam bädd som ett redigerbart utkast', async () => {
  show(0, 1);
  await waitFor(() => expect(save()).toBeEnabled());
  expect(dialog().queryByRole('radio')).toBeNull();
  expect(name()).toHaveValue('Pallkrage');
  expect(mocks.create).not.toHaveBeenCalled();
});

it('stoppar dubbelklick och inväntar även den uppdaterade listan', async () => {
  show();
  await chooseSeparate();
  let resolve!: (value: Row[]) => void;
  mocks.read.mockReturnValueOnce(new Promise<Row[]>(done => { resolve = done; }));
  const first = save();
  fireEvent.click(first);
  fireEvent.click(first);
  await waitFor(() => expect(mocks.read).toHaveBeenCalledTimes(2));
  expect(name()).toHaveValue('Pallkrage 1');
  expect(mocks.activity).not.toHaveBeenCalled();
  await act(async () => resolve([...rows]));
  await waitFor(() => expect(name()).toHaveValue('Pallkrage 2'));
  fireEvent.click(save(), { detail: 2 });
  expect(mocks.create).toHaveBeenCalledOnce();
});

it.each(['saknat id', 'fel ägare', 'saknas i listan', 'tappat svar', 'läsfel'])('stannar utan omsparning vid %s', async problem => {
  show();
  await chooseSeparate();
  if (problem === 'saknat id') mocks.create.mockResolvedValueOnce({ user_id: 'alice' });
  if (problem === 'fel ägare') mocks.create.mockResolvedValueOnce({ user_id: 'bob', id: 'foreign' });
  if (problem === 'saknas i listan') mocks.create.mockResolvedValueOnce({ user_id: 'alice', id: 'absent' });
  if (problem === 'tappat svar') mocks.create.mockImplementationOnce(async () => {
    rows.push({ id: 'already-saved', user_id: 'alice', name: 'Pallkrage 1' });
    throw new Error('timeout');
  });
  if (problem === 'läsfel') mocks.read.mockRejectedValueOnce(new Error('offline'));
  fireEvent.click(save());
  expect(await screen.findByRole('alert')).toHaveTextContent('Kontrollera dina platser');
  expect(name()).toHaveValue('Pallkrage 1');
  expect(dialog().queryByRole('button', { name: /Spara bädd/ })).toBeNull();
  fireEvent.click(dialog().getByRole('button', { name: 'Visa mina platser' }));
  expect(mocks.read).toHaveBeenCalledTimes(2);
  expect(mocks.create).toHaveBeenCalledOnce();
  expect(mocks.activity).not.toHaveBeenCalled();
  if (problem === 'tappat svar') expect(screen.getByText('Pallkrage 1')).toBeInTheDocument();
});

it('respekterar serverns gräns när den lokala listan har plats', async () => {
  show();
  await chooseSeparate();
  mocks.create.mockRejectedValueOnce(new Error('FREE_BED_LIMIT'));
  fireEvent.click(save());
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Du har nått gratisgränsen' }));
  expect(mocks.create).toHaveBeenCalledOnce();
  expect(mocks.activity).not.toHaveBeenCalled();
});

it.each(['kontobyte', 'avbrott'])('öppnar inte nästa utkast efter %s medan sparandet pågår', async action => {
  const rerender = show();
  await chooseSeparate();
  let resolve!: (value: Row) => void;
  mocks.create.mockReturnValueOnce(new Promise<Row>(done => { resolve = done; }));
  fireEvent.click(save());
  if (action === 'kontobyte') {
    mocks.user = { ...mocks.user, id: 'bob' };
    rerender();
  } else {
    fireEvent.click(dialog().getByRole('button', { name: /^Avbryt/ }));
  }
  const saved = { id: 'saved', name: 'Pallkrage 1', user_id: 'alice' };
  rows.push(saved);
  await act(async () => resolve(saved));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(mocks.activity).not.toHaveBeenCalled();
  expect(mocks.create).toHaveBeenCalledOnce();
  if (action === 'avbrott') expect(await screen.findByText('Pallkrage 1')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Ny plats' }));
  expect(name()).toHaveValue('');
});

it('fortsätter inte om en tidigare bekräftad bädd saknas efter nästa sparande', async () => {
  show();
  await chooseSeparate();
  fireEvent.click(save());
  await waitFor(() => expect(name()).toHaveValue('Pallkrage 2'));
  mocks.read.mockImplementationOnce(async () => rows.slice(1));
  fireEvent.click(save());
  expect(await screen.findByRole('alert')).toHaveTextContent('Kontrollera dina platser');
  expect(mocks.activity).toHaveBeenCalledOnce();
  expect(mocks.create).toHaveBeenCalledTimes(2);
});

it('skickar bara vidare giltiga mått och helt antal bäddar', () => {
  const intent = { kind: 'plan-beds', returnTo: '/app/beds', bed } as const;
  expect(navigationForIntent(intent).state.soilBed).toEqual(bed);
  expect(navigationForIntent({ ...intent, bed: { ...bed, beds: 1.5 } }).state).toEqual({});
});
