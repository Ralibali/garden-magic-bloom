import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Camera, Check, RotateCcw, Sprout } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { plausibleEvent } from '@/lib/plausible';
import '@/styles/product-journey-preview.css';

type DemoStep = 'plan' | 'follow' | 'learn';

/** An isolated product example: no account, persistence or garden API calls. */
export default function ProductJourneyPreview() {
  const [step, setStep] = useState<DemoStep>('follow');
  const [taskDone, setTaskDone] = useState(false);
  const tabs = useRef<Partial<Record<DemoStep, HTMLButtonElement | null>>>({});
  const pendingFocus = useRef<DemoStep | null>(null);

  useEffect(() => {
    if (pendingFocus.current === step) {
      pendingFocus.current = null;
      tabs.current[step]?.focus();
    }
  }, [step]);

  function showStep(next: DemoStep, interaction: 'tab' | 'button' = 'tab') {
    if (interaction === 'button') pendingFocus.current = next;
    setStep(next);
    if (next !== step) plausibleEvent('Product Demo Step Viewed', { demo_step: next, interaction });
  }

  function resetExample() {
    setTaskDone(false);
    setStep('follow');
  }

  return (
    <section className="od-product-preview" aria-labelledby="product-preview-heading" data-product-preview="season-journey-v1">
      <div className="od-preview-header">
        <h2 id="product-preview-heading">Din odling idag</h2>
        <span className="od-preview-example">Exempeldata</span>
      </div>
      <p className="od-preview-caption">Följ en tomat från sådd till nästa säsong.</p>
      <Tabs value={step} onValueChange={value => showStep(value as DemoStep)}>
        <TabsList className="od-preview-tabs" aria-label="Prova odlingsdagbokens tre steg">
          <TabsTrigger ref={element => { tabs.current.plan = element; }} value="plan">1. Sådd</TabsTrigger>
          <TabsTrigger ref={element => { tabs.current.follow = element; }} value="follow">2. Följ</TabsTrigger>
          <TabsTrigger ref={element => { tabs.current.learn = element; }} value="learn">3. Skörd</TabsTrigger>
        </TabsList>

        <TabsContent value="plan" className="od-preview-panel">
          <div className="od-preview-sowing">
            <span className="od-preview-sowing-icon" aria-hidden="true"><Sprout /></span>
            <div><p className="od-preview-label">Min sådd</p><h3>Tomat Sungold</h3></div>
          </div>
          <dl className="od-preview-details">
            <div><dt>Sådatum</dt><dd>28 mars</dd></div>
            <div><dt>Start</dt><dd>Förodling inomhus</dd></div>
            <div><dt>Odlingsplats</dt><dd>Växthuset</dd></div>
          </dl>
          <div className="od-preview-note"><BookOpen aria-hidden="true" /><p>”Första gången med den här sorten. Jag vill följa utvecklingen i bilder.”</p></div>
          <button type="button" className="juice-button od-preview-full" onClick={() => showStep('follow', 'button')}>Se hur plantan växer<ArrowRight aria-hidden="true" /></button>
        </TabsContent>

        <TabsContent value="follow" className="od-preview-panel">
          <div className="od-preview-photo-pair">
            <figure><img src="/images/juice/tomato-example-before.webp" alt="Exempelbild: liten tomatplanta i en såkruka" width="640" height="480" decoding="async" /><figcaption>28 april</figcaption></figure>
            <figure><img src="/images/juice/tomato-example-after.webp" alt="Exempelbild: större tomatplanta i växthuset" width="640" height="480" decoding="async" /><figcaption>19 juli</figcaption></figure>
          </div>
          <div className={`od-preview-task${taskDone ? ' is-done' : ''}`}>
            <div><p className="od-preview-label">Egen påminnelse · Tomat Sungold</p><h3>Följ upp plantan med ett foto</h3></div>
            <Camera aria-hidden="true" />
          </div>
          <div className="od-preview-actions">
            <button type="button" className="juice-button" aria-pressed={taskDone} onClick={() => setTaskDone(done => !done)}><Check aria-hidden="true" />{taskDone ? 'Klart i exemplet' : 'Markera klart'}</button>
            <button type="button" className="juice-button juice-button-secondary" onClick={() => showStep('learn', 'button')}>Se skörden<ArrowRight aria-hidden="true" /></button>
          </div>
          <p className="od-preview-feedback" role="status">{taskDone ? 'Uppgiften är klar i exemplet. Inget har sparats i en egen odling.' : 'Prova att bocka av uppgiften.'}</p>
        </TabsContent>

        <TabsContent value="learn" className="od-preview-panel">
          <div className="od-preview-harvest"><div><p className="od-preview-label">Skörd · 28 juli</p><h3>Tomat Sungold</h3><p>Växthuset</p></div><strong>1,2 <span>kg</span></strong></div>
          <div className="od-preview-learning"><p className="od-preview-label">Min lärdom till nästa år</p><h3>Ge plantorna mer plats</h3><p>”Det blev trångt i växthuset. Nästa säsong vill jag prova färre plantor och jämföra skörden.”</p></div>
          <p className="od-preview-explainer">Sådatum, bilder, skörd och lärdomar hör till samma odling.</p>
          <Link to="/sakalender?via=produktvisning" className="juice-button od-preview-full">Skapa min såkalender<ArrowRight aria-hidden="true" /></Link>
        </TabsContent>
      </Tabs>
      <div className="od-preview-footer"><span>En exempelodling. Din egen dagbok börjar tom.</span><button type="button" onClick={resetExample} aria-label="Börja om produktvisningen"><RotateCcw aria-hidden="true" />Börja om</button></div>
    </section>
  );
}

export function ProductJourneyTimeline() {
  return (
    <section className="od-product-journey juice-container" aria-labelledby="product-journey-heading">
      <div className="od-journey-header"><div><p className="juice-eyebrow">Från frö till erfarenhet</p><h2 id="product-journey-heading">Vet vad du ska göra nu.<br />Minns vad som fungerade nästa år.</h2></div><span className="od-preview-example">Exempelodling · Tomat Sungold</span></div>
      <ol className="od-journey-timeline">
        <li><span>1. Sådd · 28 mars</span><h3>Början på en ny odling</h3><p>Spara sort, datum och odlingsplats. Din såkalender hjälper dig att planera nästa steg.</p></li>
        <li><span>2. Utveckling · 19 juli</span><h3>Se vad som har hänt</h3><p>Jämför dina egna foton och skriv en kort anteckning medan du minns.</p></li>
        <li><span>3. Skörd · 28 juli</span><h3>Samla det odlingen gav</h3><p>Logga skörden och koppla den till rätt sådd och bädd.</p></li>
        <li className="od-journey-learning"><span>4. Lärdom · Nästa säsong</span><h3>Ta erfarenheten vidare</h3><p>Spara vad du vill göra igen och vad du vill prova annorlunda nästa år.</p></li>
      </ol>
    </section>
  );
}
