import { Fragment } from "react";
import CqUnit from "./CqUnit";
import { POSTER_CLEAN_CSS, fitBand, planCityPlacement, PC_MAX_LEG_ROWS, PC_ALL_DATES_LINE, SUBTITLE_LINE_1, SUBTITLE_LINE_2 } from "../lib/poster-clean";
import { posterAspect } from "../lib/poster-formats";
import { formatEventDate, formatEventDates, formatMonthDayLong } from "../lib/dates";
import { getDoorLabel } from "../lib/shows-shared";
import { LYRIST_MARK_D } from "./lyristMark";

const LOGO_W = 2247 / 762;
const VIEW_W = 9;
const INK = "#0F1E33";

export type PosterNight = { date: string; doorTime?: string; doorLabel?: string };

export type PosterLegShow = {
  date: string;
  dates?: string[];
  venue: string;
  city: string;
  region: string;
};

export type PosterCleanProps = {
  city?: string;
  region?: string;
  venue?: string;
  venueLabel?: string;
  posterLine?: string;
  address?: string;
  hideHost?: boolean;
  date?: string;
  nights?: PosterNight[];
  shows?: PosterLegShow[];
  doorTime?: string;
  doorLabel?: string;
  tags?: string;
  invite?: boolean;
  slug?: string;
  showQr?: boolean;
  alwaysQr?: boolean;
  photoSrc?: string;
  qrSrc?: string;
};

function Field({ value, placeholder, invite }: { value: string; placeholder: string; invite?: boolean }) {
  if (value) return <>{value}</>;
  if (invite) return <span className="pc-chip">{placeholder}</span>;
  return null;
}


export default function PosterClean({
  city,
  region,
  venue,
  venueLabel,
  posterLine,
  address,
  hideHost,
  date,
  nights,
  shows,
  doorTime,
  doorLabel,
  tags,
  invite,
  slug,
  showQr,
  alwaysQr,
  photoSrc = "/images/home/new-era-1.jpg",
  qrSrc,
}: PosterCleanProps) {
  const cityLine = [city, region]
    .map((s) => s?.trim())
    .filter(Boolean)
    .join(", ");
  const rawVenue = posterLine?.trim() || venueLabel?.trim() || venue?.trim() || "";
  const rawStreet = address?.trim() || "";
  const leadNum = (v: string) => v.match(/^\d+/)?.[0];
  const venueIsStreet = !invite && !!leadNum(rawVenue) && (!rawStreet || leadNum(rawStreet) === leadNum(rawVenue));
  const venueLine = hideHost ? cityLine : venueIsStreet ? rawStreet || rawVenue : rawVenue;
  const streetLine = hideHost || venueIsStreet ? "" : rawStreet;
  const tagLine = tags?.trim() || "";
  const showVenue = !!venueLine || (!hideHost && !!invite);
  const nightList = nights && nights.length >= 2 ? [...nights].sort((x, y) => x.date.localeCompare(y.date)) : null;
  const nightDoors = (n: PosterNight) => (n.doorLabel || n.doorTime ? (n.doorLabel || `Doors ${n.doorTime}`).replace(/^doors open at (.+)$/i, "Doors $1") : "");
  const mixedDoors = !!nightList && new Set(nightList.map((n) => (n.doorLabel || n.doorTime ? getDoorLabel(n) : ""))).size > 1;
  const nightRows = mixedDoors && nightList ? nightList.map((n) => ({ date: formatMonthDayLong(n.date), doors: nightDoors(n) })) : [];
  const dateLine = nightList ? formatEventDates(nightList.map((n) => n.date)) : date ? formatEventDate(date) : "";
  const hasDoors = (d: { doorLabel?: string; doorTime?: string }) => !!(d.doorLabel || d.doorTime);
  const doorsLine = nightList ? (hasDoors(nightList[0]) ? getDoorLabel(nightList[0]) : "") : date && hasDoors({ doorLabel, doorTime }) ? getDoorLabel({ doorLabel, doorTime }) : "";
  const rightLen = nightRows.length
    ? Math.max(...nightRows.map((r) => r.date.length)) + Math.max(...nightRows.map((r) => r.doors.length)) + 3
    : Math.max(dateLine.length, doorsLine.length);
  const rightRowCount = nightRows.length || (date || nightList ? (doorsLine ? 2 : 1) : 0);
  const autoPlan = !invite && !hideHost && !!cityLine && !!rightRowCount ? planCityPlacement(rightLen, rightRowCount, venueLine, streetLine, cityLine) : null;
  const cityToRight = autoPlan === "right";
  const addressLine = hideHost ? "" : [streetLine, cityToRight ? "" : cityLine].filter(Boolean).join(", ");
  const showAddress = !hideHost && (!!addressLine || !!invite);
  const twoColForced = autoPlan === "left" || autoPlan === "right";
  const fit = twoColForced ? { stacked: false, venue: 1, address: 1 } : fitBand(rightLen, nightRows.length ? nightRows.length : 1, venueLine, streetLine, hideHost ? "" : cityLine);
  const cellStyle = (r: number) => (r < 1 ? { fontSize: `calc(var(--pc-text) * ${r})` } : undefined);
  const leg = shows && shows.length >= 2 ? shows : null;
  const overflow = !!leg && leg.length > PC_MAX_LEG_ROWS;
  const legRows = (leg ? (overflow ? leg.slice(0, PC_MAX_LEG_ROWS - 1) : leg) : []).map((sh) => ({
    date: sh.dates && sh.dates.length >= 2 ? formatEventDates(sh.dates, false) : formatMonthDayLong(sh.date),
    place: [sh.city, sh.region].map((v) => v?.trim()).filter(Boolean).join(", "),
    venue: sh.venue.trim(),
  }));
  const withQr = alwaysQr || ((!!date || !!nightList || !!leg) && showQr !== false);
  const rsvpPath = slug ? `/rsvp/${slug}` : "/rsvp";
  const qr = qrSrc ?? `/api/qr?d=${encodeURIComponent(rsvpPath)}`;

  return (
    <div className="pc" style={{ aspectRatio: posterAspect("pdf") }}>
      <style dangerouslySetInnerHTML={{ __html: POSTER_CLEAN_CSS }} />
      <CqUnit />
      <div className="pc-top">
        <svg className="pc-lockup" role="img" aria-label="Lyrist Records presents" viewBox={`0 0 ${VIEW_W} 1`}>
          <path d={LYRIST_MARK_D} fill={INK} fillRule="evenodd" transform={`scale(${LOGO_W / 2247})`} />
          <text x={3.1242} y={0.7165} fontSize={0.7445} fontWeight={500} fill={INK}>
            Records
          </text>
          <text x={6.0} y={0.7165} fontSize={0.7445} fontWeight={500} fill={INK}>
            presents
          </text>
        </svg>
        <h1 className="pc-title">FROM THE GROUND UP</h1>
        <p className="pc-sub">
          {SUBTITLE_LINE_1}
          <br />
          {SUBTITLE_LINE_2}
        </p>
      </div>
      <img className="pc-photo" src={photoSrc} alt="" />
      <div className="pc-band">
        {leg ? (
          <div className="pc-leg">
            {legRows.map((r) => (
              <Fragment key={r.date + r.place}>
                <p className="pc-leg-date">{r.date}</p>
                <p className="pc-leg-place">{r.place}</p>
                <p className="pc-leg-venue">{r.venue}</p>
              </Fragment>
            ))}
            {overflow && <p className="pc-leg-all">{PC_ALL_DATES_LINE}</p>}
          </div>
        ) : (
          <div className={fit.stacked ? "pc-cols pc-stacked" : "pc-cols"}>
            <div className="pc-left">
              {showVenue && (
                <p className="pc-venue" style={cellStyle(fit.venue)}>
                  <Field value={venueLine} placeholder="Your venue" invite={invite} />
                </p>
              )}
              {showAddress && (
                <p className="pc-address" style={cellStyle(fit.address)}>
                  {streetLine && (cityLine && !cityToRight ? `${streetLine},` : streetLine)}
                  {streetLine && cityLine && !cityToRight && " "}
                  {cityLine && !cityToRight && <span className="pc-city-part">{cityLine}</span>}
                  {!streetLine && !cityLine && invite && <span className="pc-chip">Your address</span>}
                </p>
              )}
            </div>
            {(date || nightList || invite || cityToRight) && (
              <div className="pc-right-col">
                {nightRows.length ? (
                  <div className="pc-nights">
                    {nightRows.map((r) => (
                      <Fragment key={r.date}>
                        <p className="pc-nights-date">{r.date}</p>
                        <p className="pc-nights-doors">{r.doors || null}</p>
                      </Fragment>
                    ))}
                  </div>
                ) : (
                  <>
                    <p className="pc-right pc-date">{dateLine || null}</p>
                    {doorsLine && <p className="pc-right">{doorsLine}</p>}
                  </>
                )}
                {cityToRight && <p className="pc-right">{cityLine}</p>}
              </div>
            )}
          </div>
        )}
        {withQr && (
          <div className="pc-qr">
            <img className="pc-qr-img" src={qr} alt="" />
            {tagLine && <p className="pc-qr-tag">{tagLine} at</p>}
            <p className="pc-qr-cap">peytspencer.com/rsvp</p>
          </div>
        )}
      </div>
    </div>
  );
}
