import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatKg } from "@/lib/formatNumber";
import {
  buildSeasonSummary,
  type SeasonShareInput,
  shareSeasonText,
} from "@/lib/seasonShare";
import { toast } from "@/hooks/use-toast";
import { exportPhotoComparison, shareWasCancelled } from '@/lib/photoComparisonShare';
import { photoDate } from '@/lib/photoAlbum';

function drawSeasonImage(
  canvas: HTMLCanvasElement,
  season: SeasonShareInput,
  milestoneDate?: string,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Bilden kunde inte skapas");
  canvas.width = 1080;
  canvas.height = 1350;
  ctx.fillStyle = "#f4f0e4";
  ctx.fillRect(0, 0, 1080, 1350);
  ctx.fillStyle = "#244c3a";
  ctx.fillRect(0, 0, 1080, 830);
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.fillStyle = i % 2 ? "#365e43" : "#315540";
    ctx.ellipse(
      940 + (i % 2) * 45,
      120 + i * 110,
      170,
      45,
      -0.65,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.textAlign = "left";
  ctx.fillStyle = "#c8d6b2";
  ctx.font = "24px system-ui";
  ctx.fillText(milestoneDate ? 'MIN FÖRSTA LOGGADE SKÖRD' : "MIN ODLINGSSÄSONG", 85, 105);
  ctx.fillStyle = "#f4f0e4";
  ctx.font = "80px Georgia, serif";
  ctx.fillText(String(season.year), 85, 210);
  const weight = formatKg(season.totalGrams / 1000);
  let size = 150;
  ctx.font = `${size}px Georgia, serif`;
  while (ctx.measureText(weight).width > 870 && size > 55) {
    size -= 4;
    ctx.font = `${size}px Georgia, serif`;
  }
  ctx.fillText(weight, 85, 485);
  ctx.font = "34px system-ui";
  ctx.fillText("kilo skördeglädje", 90, 545);
  ctx.fillStyle = "#d8e0c8";
  ctx.font = "26px system-ui";
  ctx.fillText(
    milestoneDate ? '1 registrerad skörd' : `${season.harvestCount} skördetillfällen · ${season.sowingsCount} sådder`,
    90,
    645,
  );
  ctx.font = "22px system-ui";
  ctx.fillText(
    milestoneDate ? photoDate(milestoneDate) : season.climateZone
      ? `Odlat i zon ${season.climateZone}`
      : "Min trädgård, min säsong",
    90,
    710,
  );
  const top =
    [...season.topCrops].filter((c) => c.grams > 0).sort((a, b) =>
      b.grams - a.grams
    )[0];
  ctx.fillStyle = "#60705b";
  ctx.font = "22px system-ui";
  ctx.fillText(milestoneDate ? 'FRÅN MIN ODLING' : "STÖRST SKÖRD", 85, 910);
  ctx.fillStyle = "#244c3a";
  ctx.font = "44px Georgia, serif";
  const label = top?.variety || "Nästa skörd väntar";
  let text = label;
  while (ctx.measureText(text).width > 900 && text.length > 1) {
    text = text.slice(0, -2) + "…";
  }
  ctx.fillText(text, 85, 972);
  ctx.font = "24px system-ui";
  ctx.fillText(
    top ? `${formatKg(top.grams / 1000)} kg` : "En säsong att följa",
    85,
    1018,
  );
  ctx.font = "22px system-ui";
  ctx.fillStyle = "#60705b";
  ctx.fillText(milestoneDate ? 'FÖLJ DIN EGEN ODLING' : "SKÖRDENS UPPSKATTADE VÄRDE", 85, 1100);
  ctx.fillStyle = "#244c3a";
  ctx.font = milestoneDate ? '30px Georgia, serif' : "54px Georgia, serif";
  ctx.fillText(
    milestoneDate ? 'odlingsdagboken.com/sakalender' : `${Math.round(season.valueSek ?? 0).toLocaleString("sv-SE")} kr`,
    85,
    1172,
  );
  ctx.font = "22px system-ui";
  ctx.fillText("Odlingsdagboken · odlingsdagboken.com", 85, 1280);
}
export default function SeasonShareDialog(
  { season, milestoneDate }: { season: SeasonShareInput; milestoneDate?: string },
) {
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const active = useRef(true);
  const exportVersion = useRef(0);
  const updateOpen = (value: boolean) => { exportVersion.current += 1; setOpen(value); };
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const title = milestoneDate ? 'Min första loggade skörd' : `Min odlingssäsong ${season.year}`;
  useEffect(() => {
    if (open) {
      const frame = requestAnimationFrame(() => {
        try {
          if (canvas.current) drawSeasonImage(canvas.current, season, milestoneDate);
        } catch {
          setError("Bilden kunde inte skapas. Du kan dela som text.");
        }
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [open, season, milestoneDate]);
  const exportImage = async (share: boolean) => {
    if (!canvas.current) return;
    const version = exportVersion.current;
    setBusy(true);
    setError("");
    try {
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.current!.toBlob(
          (b) => b ? resolve(b) : reject(new Error()),
          "image/png",
        )
      );
      await exportPhotoComparison(blob, { title, filename: milestoneDate ? `min-forsta-skord-${milestoneDate}.png` : `min-odlingssasong-${season.year}.png`, publicUrl: 'https://odlingsdagboken.com/sakalender?via=skord' }, share ? 'share' : 'save', () => active.current && exportVersion.current === version);
    } catch (e) {
      if (active.current && !shareWasCancelled(e)) {
        setError(
          "Kunde inte dela bilden. Prova att spara den eller dela texten.",
        );
      }
    } finally {
      if (active.current) setBusy(false);
    }
  };
  return (
    <>
      <Button variant="outline" onClick={() => updateOpen(true)}>
        {milestoneDate ? 'Dela min första skörd' : 'Dela säsongen'}
      </Button>
      <Dialog open={open} onOpenChange={updateOpen}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{milestoneDate ? title : 'Din säsong att dela'}</DialogTitle>
            <DialogDescription>
              Förhandsgranska bilden. {milestoneDate ? 'Grödan, datumet och vikten visas.' : 'Säsongens summering och eventuell odlingszon visas.'} Exakt plats och privata anteckningar läggs inte till.
            </DialogDescription>
          </DialogHeader>
          <canvas
            ref={canvas}
            role="img"
            aria-label={milestoneDate ? `${title}, ${photoDate(milestoneDate)}, ${formatKg(season.totalGrams / 1000)} kg` : buildSeasonSummary(season)}
            className="mx-auto w-full max-w-[320px] rounded-xl"
          />
          <div className="grid grid-cols-2 gap-2">
            <Button disabled={busy} onClick={() => void exportImage(true)}>
              Dela bild
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void exportImage(false)}
            >
              Spara PNG
            </Button>
          </div>
          <Button
            variant="ghost"
            onClick={async () => {
              const version = exportVersion.current;
              const result = await shareSeasonText(milestoneDate ? `${title}: ${formatKg(season.totalGrams / 1000)} kg ${season.topCrops[0]?.variety || ''}, ${photoDate(milestoneDate)}. Följ din egen odling: https://odlingsdagboken.com/sakalender` : buildSeasonSummary(season));
              if (result === 'cancelled' || !active.current || exportVersion.current !== version) return;
              toast({
                title: result === "copied"
                  ? "Texten är kopierad"
                  : result === "failed"
                  ? "Kunde inte dela texten"
                  : "Delningsdialogen är klar",
              });
            }}
          >
            Dela som text
          </Button>
          {error && <p role="alert">{error}</p>}
        </DialogContent>
      </Dialog>
    </>
  );
}
