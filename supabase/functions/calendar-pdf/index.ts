// @ts-nocheck -- runtime-validated Deno edge function; generic client typing is too strict here
// Lead magnet: genererar en PDF med odlingskalendern för valfri klimatzon.
// Anropas publikt (verify_jwt = false) från /odlingskalender.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors'
import { normalizeZone } from '../_shared/sowingWeeks.ts'
import { calendarLib } from '../_shared/calendarLib.ts'
import { calendarYear } from '../_shared/calendarYear.ts'
import { monthCrops } from '../_shared/monthCrops.ts'
import { renderCalendarPdf } from '../_shared/calendarPdf.ts'

Deno.serve((req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const url = new URL(req.url)
    const zone = normalizeZone(url.searchParams.get('zon') ?? url.searchParams.get('zone'))
    const year = calendarYear(url.searchParams.get('ar') ?? url.searchParams.get('year'))
    const months = calendarLib.MONTHS_SV.map((monthName, index) => {
      const weeks = calendarLib.buildMonthGrid(year, index + 1).map(({ week }) => calendarLib.getWeekGuide(zone, week))
      return { monthName, ...monthCrops(weeks) }
    })
    const pdf = renderCalendarPdf(zone, year, months)

    return new Response(pdf, {
      status: 200,
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="odlingskalender-${year}-zon-${zone}.pdf"`,
        'Cache-Control': 'public, max-age=86400',
      },
    })
  } catch (error) {
    console.error('calendar-pdf error', error)
    return new Response(JSON.stringify({ error: 'Kunde inte skapa PDF' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
