import { POSTER_CLEAN_CSS, fitBand, SUBTITLE_LINE_1, SUBTITLE_LINE_2 } from "../lib/poster-clean";
import { posterAspect } from "../lib/poster-formats";
import { formatEventDate } from "../lib/dates";
import { getDoorLabel } from "../lib/shows-shared";
import { LYRIST_MARK_D } from "./lyristMark";

const LOGO_W = 2247 / 762;
const VIEW_W = 9;
const INK = "#0F1E33";

export type PosterCleanProps = {
  city?: string;
  region?: string;
  venue?: string;
  venueLabel?: string;
  posterLine?: string;
  address?: string;
  hideHost?: boolean;
  date?: string;
  doorTime?: string;
  doorLabel?: string;
  tags?: string;
  invite?: boolean;
  slug?: string;
  showQr?: boolean;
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
  doorTime,
  doorLabel,
  tags,
  invite,
  slug,
  showQr,
  photoSrc = "/images/home/new-era-1.jpg",
  qrSrc,
}: PosterCleanProps) {
  const cityLine = [city, region]
    .map((s) => s?.trim())
    .filter(Boolean)
    .join(", ");
  const venueLine = posterLine?.trim() || venueLabel?.trim() || venue?.trim() || "";
  const addressLine = address?.trim() || "";
  const tagLine = tags?.trim() || "";
  const showCity = !!cityLine || !!invite;
  const showVenue = !hideHost && (!!venueLine || !!invite);
  const showAddress = !hideHost && (!!addressLine || !!invite);
  const dateLine = date ? formatEventDate(date) : "";
  const doorsLine = date ? getDoorLabel({ doorLabel, doorTime }) : "";
  const { city: cityFit, venue: venueFit, address: addressFit } = fitBand(cityLine, dateLine, venueLine, doorsLine, addressLine);
  const cellStyle = (r: number) => (r < 1 ? { fontSize: `calc(var(--pc-text) * ${r})` } : undefined);
  const cityStyle = cityFit.ratio < 1 ? { fontSize: `calc(4.25cqw * ${cityFit.ratio})` } : undefined;
  const withQr = !!date && showQr !== false;
  const rsvpPath = slug ? `/rsvp/${slug}` : "/rsvp";
  const qr = qrSrc ?? `/api/qr?d=${encodeURIComponent(rsvpPath)}`;

  return (
    <div className="pc" style={{ aspectRatio: posterAspect("pdf") }}>
      <style dangerouslySetInnerHTML={{ __html: POSTER_CLEAN_CSS }} />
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
        {(showCity || date || invite) && (
          <div className="pc-row">
            {showCity && (
              <p className={cityFit.wrap ? "pc-city pc-wrap" : "pc-city"} style={cityStyle}>
                <Field value={cityLine} placeholder="Your city" invite={invite} />
              </p>
            )}
            {(date || invite) && <p className="pc-right pc-date">{dateLine || null}</p>}
          </div>
        )}
        {(showVenue || date || invite) && (
          <div className="pc-row">
            {showVenue && (
              <p className={venueFit.wrap ? "pc-venue pc-wrap" : "pc-venue"} style={cellStyle(venueFit.ratio)}>
                <Field value={venueLine} placeholder="Your venue" invite={invite} />
              </p>
            )}
            {(date || invite) && <p className="pc-right">{doorsLine || null}</p>}
          </div>
        )}
        {showAddress && (
          <div className="pc-row">
            <p className="pc-address" style={{ ...cellStyle(addressFit.ratio), whiteSpace: addressFit.wrap ? "normal" : "nowrap" }}>
              <Field value={addressLine} placeholder="Street address" invite={invite} />
            </p>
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
