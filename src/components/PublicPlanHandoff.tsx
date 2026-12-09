import React, { useState } from 'react';
import { getCropTiming } from '@/data/sowingMatrix';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ArrowRight, CalendarDays, Sprout } from 'lucide-react';
import { nextStarterStep, type StarterPlan } from '@/lib/starterPlan';
import { localDateKey } from '@/lib/gardenToday';

interface PublicPlanHandoffProps {
  plan: any;
  onNavigate: (path: string, state?: Record<string, unknown>) => void;
  onDismiss: () => void;
  starterPlan?: StarterPlan | null;
}

export default function PublicPlanHandoff({ plan, onNavigate, onDismiss, starterPlan }: PublicPlanHandoffProps) {
  const crops = starterPlan?.crops || plan?.crops || plan?.recommendedCrops || (plan?.crop ? [plan.crop] : []);
  const methods = plan?.methods || (plan?.method ? [plan.method] : []);
  const isAkuten = plan?.type === 'odlingsakuten';
  const label = isAkuten ? 'felsökning' : plan?.type === 'sakalender' ? 'såkalender' : 'odlingsplan';
  const [choice, setChoice] = useState('');
  const crop = plan?.crop || (crops.includes(choice) ? choice : crops[0]);
  const calendar = plan?.type === 'sakalender';
  const zone = starterPlan?.zone || Number(plan?.zone ?? plan?.climateZone) || 3;
  const variety = plan?.varieties?.[crop];
  const cropLabel = variety ? crop + ' ' + variety : crop;
  const symptom = plan?.symptom;
  const next = nextStarterStep(starterPlan);
  const selectedStep = starterPlan?.steps.find(step => step.crop === crop && step.windowEnd >= localDateKey());
  const calendarSeason = next ? Number(next.date.slice(0, 4)) : undefined;
  const dateLabel = (value: string) => new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(value + 'T12:00:00'));

  return (
    <Card className="border-primary/30 bg-primary text-primary-foreground shadow-sm overflow-hidden">
      <CardContent className="p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row gap-4 lg:items-center lg:justify-between">
          <div>
            <Badge variant="secondary" className="mb-3 gap-1"><CalendarDays className="h-3.5 w-3.5" /> {plan?.type ? 'Sparat från verktyget' : 'Dina önskade grödor'}</Badge>
            <h2 className="font-serif text-2xl sm:text-3xl mb-2">
              {isAkuten ? 'Spara problemet på en växt' : starterPlan ? 'Din odlingsplan är sparad' : (calendar && plan?.season ? 'Min såkalender ' + plan.season : `Din ${label} väntar på dig`)}
            </h2>
            <p className="text-sm text-primary-foreground/85 leading-relaxed max-w-2xl">
              {isAkuten
                ? `Du felsökte ${crop ? crop.toLowerCase() : 'en planta'}${symptom ? ` med “${String(symptom).toLowerCase()}”` : ''}. Spara det i problemloggen så kan du följa upp vad som faktiskt hjälpte.`
                : `${crops.length > 0 ? `Du valde ${crops.slice(0, 6).join(', ')}${crops.length > 6 ? ' med flera' : ''}. ` : ''}${methods.length > 0 ? `Odlingssätt: ${methods.join(', ')}. ` : ''}Logga en sådd eller välj vilka påminnelser du vill ha.`}
            </p>
            {!isAkuten && starterPlan && <div className="mt-4 rounded-xl border border-primary-foreground/25 p-3">
              <p className="text-xs font-medium">{next ? 'Nästa planerade steg' : 'Dina val finns kvar'}</p>
              <p className="mt-1 font-medium">{next ? `${next.title} · ${dateLabel(next.date)}` : 'Öppna kalendern för att välja nästa säsong eller gröda.'}</p>
              <p className="mt-1 text-xs text-primary-foreground/80">{next ? `Ungefärlig period till ${dateLabel(next.windowEnd)} i zon ${zone}. Kontrollera fröpåsen och lokala förhållanden.` : 'Logga en sådd först när du faktiskt har sått.'}</p>
              {next?.note && <p className="mt-2 text-xs text-primary-foreground/80">{next.note}</p>}
            </div>}
          </div>
          <div className="flex flex-col sm:flex-row lg:flex-col gap-2 lg:w-56">
            {isAkuten ? (
              <>
                <Button
                  variant="secondary"
                  className="justify-between"
                  onClick={() => onNavigate('/app/pests', {
                    prefill: {
                      pest_name: symptom || 'Odlingssymtom',
                      notes: [crop && `Växt: ${crop}`, plan?.place && `Plats: ${plan.place}`].filter(Boolean).join('. '),
                      crop,
                    },
                  })}
                >
                  Spara på en växt <ArrowRight className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  className="bg-transparent border-primary-foreground/40 text-primary-foreground hover:bg-primary-foreground/10 justify-between"
                  onClick={() => onNavigate('/app/sowings', { prefill: { variety: crop }, prefillCrop: crop })}
                >
                  Lägg till växten <Sprout className="h-4 w-4" />
                </Button>
              </>
            ) : (calendar || starterPlan) && crops.length ? (
              <>
                <label className="grid gap-1 text-sm">Gröda
                  <select value={crop} onChange={e => setChoice(e.target.value)} className="rounded-md bg-background p-2 text-foreground">
                    {crops.map((name: string) => <option key={name} value={name}>{name}{plan?.varieties?.[name] ? ' · ' + plan.varieties[name] : ''}</option>)}
                  </select>
                </label>
                <Button variant="secondary" onClick={() => onNavigate('/app/calendar', { planCrops: crops, zone, season: calendarSeason ?? plan?.season, includeCurrentWindows: !!starterPlan })}>Öppna planen <CalendarDays className="ml-2 h-4 w-4" /></Button>
                <Button variant="outline" className="bg-transparent border-primary-foreground/40 text-primary-foreground hover:bg-primary-foreground/10" onClick={() => onNavigate('/app/sowings', { prefill: { variety: cropLabel, type: selectedStep?.kind === 'indoor' ? 'indoor' : selectedStep?.kind === 'direct' ? 'direct' : getCropTiming(crop, zone)?.preStart ? 'indoor' : 'direct' } })}>Jag har sått – logga <Sprout className="ml-2 h-4 w-4" /></Button>
              </>
            ) : (
              <>
                <Button variant="secondary" className="justify-between" onClick={() => onNavigate('/app/beds')}>Skapa odlingsplats <ArrowRight className="h-4 w-4" /></Button>
                <Button variant="outline" className="bg-transparent border-primary-foreground/40 text-primary-foreground hover:bg-primary-foreground/10 justify-between" onClick={() => onNavigate('/app/sowings', crop ? { prefill: { variety: crop }, prefillCrop: crop } : undefined)}>Logga sådd <Sprout className="h-4 w-4" /></Button>
              </>
            )}
            <button type="button" onClick={onDismiss} className="text-xs text-primary-foreground/75 hover:text-primary-foreground">Dölj förslaget</button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
