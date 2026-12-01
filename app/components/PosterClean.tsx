import { POSTER_CLEAN_CSS, FTGU_SUBTITLE } from "../lib/poster-clean";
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

const [subPhrase, subDescriptor] = FTGU_SUBTITLE.split(", ");
const [subLead, subName] = subDescriptor.split(" by ");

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
          {subPhrase}, {subLead}
          <br />
          by {subName}
        </p>
      </div>
      <img className="pc-photo" src={photoSrc} alt="" />
      <div className="pc-band">
        {showCity && (
          <p className="pc-city">
            <Field value={cityLine} placeholder="Your city" invite={invite} />
          </p>
        )}
        {hideHost ? (
          (date || tagLine) && (
            <div className="pc-when">
              {date && <p className="pc-date">{formatEventDate(date)}</p>}
              {date && <p className="pc-doors">{getDoorLabel({ doorLabel, doorTime })}</p>}
              {tagLine && <p className="pc-tags">{tagLine}</p>}
            </div>
          )
        ) : (
          <>
            {date && <p className="pc-date">{formatEventDate(date)}</p>}
            {showVenue && (
              <p className="pc-venue">
                <Field value={venueLine} placeholder="Your venue" invite={invite} />
              </p>
            )}
            {date && <p className="pc-doors">{getDoorLabel({ doorLabel, doorTime })}</p>}
            {showAddress && (
              <p className="pc-address">
                <Field value={addressLine} placeholder="Street address" invite={invite} />
              </p>
            )}
            {tagLine && <p className="pc-tags">{tagLine}</p>}
          </>
        )}
        {withQr && (
          <div className="pc-qr">
            <img className="pc-qr-img" src={qr} alt="" />
            <p className="pc-qr-cap">peytspencer.com/rsvp</p>
          </div>
        )}
      </div>
    </div>
  );
}
