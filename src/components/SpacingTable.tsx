import { SATIDER_PATH } from '@/lib/guideRoutes';
import { plantsInBed, rangeLabel, SPACING_BEDS, SPACING_CROPS, SPACING_SOURCES } from '@/lib/plantSpacing';

/** Tabellen och råden visas i webbläsaren och i den förrenderade sidan. */
export function SpacingTable() {
  const bed = SPACING_BEDS[0];
  return <section className="max-w-none [&_h2]:mb-2 [&_h2]:mt-10 [&_h2]:font-serif [&_h2]:text-2xl [&_p]:my-3 [&_p]:leading-relaxed [&_a]:text-primary [&_a]:underline [&_td]:py-2 [&_td]:pr-2 [&_ul]:list-disc [&_ul]:pl-5">
    <h2>Plantavstånd och radavstånd i tabell</h2>
    <p>”Planta” är avståndet mellan plantorna i raden och ”Rad” avståndet mellan raderna. ”Antal” visar hur många plantor som får plats i en hel pallkrage.</p>
      <table className="w-full text-sm">
        <thead><tr><th scope="col" className="text-left">Grönsak</th><th scope="col" className="text-left">Planta</th><th scope="col" className="text-left">Rad</th><th scope="col" className="text-left">Antal</th></tr></thead>
        <tbody>{SPACING_CROPS.map(crop => <tr key={crop.name}>
          <th scope="row" className="py-2 pr-2 text-left font-normal">{crop.guide ? <a href={`${SATIDER_PATH}/${crop.guide}`}>{crop.name}</a> : crop.name}{crop.note && <small className="block text-muted-foreground">{crop.note}</small>}</th>
          <td>{rangeLabel(crop.plant)}</td><td>{rangeLabel(crop.row)}</td><td>{plantsInBed(crop, bed.length, bed.width).label}</td>
        </tr>)}</tbody>
      </table>
    <h2>Kan du plantera tätare i en pallkrage?</h2>
    <p>Ofta, ja. Radavståndet på friland ger plats att gå och rensa. I en pallkrage når du plantorna från sidan. Då kan du börja med det mindre måttet. Välj det större när du vill ha stora huvuden eller rötter, eller när du har svårt att vattna ofta.</p>
    <h2>Vad händer om du planterar för tätt?</h2>
    <p>Plantorna delar på ljus, vatten och näring. Rotfrukter blir små och sallat bildar sämre huvuden. Bladen torkar också långsammare efter regn, och då trivs svamp bättre. Gallra i tid och ät det du gallrar bort av rödbeta, morot och sallat.</p>
    <h2>Källor</h2>
    <ul>{Object.values(SPACING_SOURCES).map(source => <li key={source.url}><a href={source.url}>{source.label}</a></li>)}</ul>
    <p>Fröpåsens råd gäller före tabellen, eftersom sorter blir olika stora. Räkna också ut <a href="/verktyg/jordkalkylator-pallkrage">hur mycket jord bädden behöver</a> och <a href="/verktyg/vaxtfoljd">kontrollera växtföljden</a>.</p>
  </section>;
}
