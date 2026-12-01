import { POSTER_CLEAN_CSS, FTGU_SUBTITLE } from "../lib/poster-clean";
import { posterAspect } from "../lib/poster-formats";
import { formatEventDate } from "../lib/dates";
import { getDoorLabel } from "../lib/shows-shared";
import { LYRIST_MARK_D } from "./lyristMark";

const LOGO_W = 2247 / 762;
const VIEW_W = 5.826;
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
  const rsvpPath = slug ? `/rsvp/${slug}` : "/rsvp";
  const qr = qrSrc ?? `/api/qr?d=${encodeURIComponent(rsvpPath)}`;

  return (
    <div className="pc" style={{ aspectRatio: posterAspect("pdf") }}>
      <style dangerouslySetInnerHTML={{ __html: POSTER_CLEAN_CSS }} />
      <div className="pc-top">
        <svg className="pc-lockup" role="img" aria-label="Lyrist Records" viewBox={`0 0 ${VIEW_W} 1`}>
          <path d={LYRIST_MARK_D} fill={INK} fillRule="evenodd" transform={`scale(${LOGO_W / 2247})`} />
          <text x={3.1242} y={0.7165} fontSize={0.7445} fontWeight={500} fill={INK}>
            Records
          </text>
        </svg>
        <h1 className="pc-title">
          <span>FROM THE</span>
          <span>GROUND UP</span>
        </h1>
        <p className="pc-sub">{FTGU_SUBTITLE}</p>
      </div>
      <div className="pc-stage">
        <img className="pc-photo" src={photoSrc} alt="" />
      </div>
      <div className="pc-band">
        <div className="pc-info">
          {date && (
            <>
              <p className="pc-date">{formatEventDate(date)}</p>
              <p className="pc-doors">{getDoorLabel({ doorLabel, doorTime })}</p>
            </>
          )}
          {showCity && (
            <p className="pc-city">
              <Field value={cityLine} placeholder="Your city" invite={invite} />
            </p>
          )}
          {showVenue && (
            <p className="pc-venue">
              <Field value={venueLine} placeholder="Your venue" invite={invite} />
            </p>
          )}
          {showAddress && (
            <p className="pc-address">
              <Field value={addressLine} placeholder="Street address" invite={invite} />
            </p>
          )}
          {tagLine && <p className="pc-tags">{tagLine}</p>}
        </div>
        {date && showQr !== false && (
          <div className="pc-qr">
            <div className="pc-qr-tile">
              <img src={qr} alt="" />
            </div>
            <p className="pc-qr-cap">peytspencer.com/rsvp</p>
          </div>
        )}
      </div>
    </div>
  );
}
