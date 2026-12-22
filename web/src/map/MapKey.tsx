import type { ReactNode } from "react"
import { MAX_MINUTES } from "./hills"

type MapKeyProps = {
  playing: boolean
  plannedBridge: boolean
  peoplePerLight: number
  startsOpen: boolean
}

/** What each thing on the map means, with a small drawing of how it looks up close. */
export function MapKey({ playing, plannedBridge, peoplePerLight, startsOpen }: MapKeyProps) {
  return (
    <details className="legend" open={startsOpen}>
      <summary>Map key</summary>
      <ul aria-label="Map key">
        {playing && (
          <>
            <Item picture={<ClosedRoad />} short>
              <strong>Closed road</strong>
            </Item>
            <Item picture={<SlowedRoad />} short>
              <strong>Slowed road</strong>
            </Item>
            <Item picture={<FloodWater />}>
              <strong>Water</strong>: a reported place, not how far it spread
            </Item>
          </>
        )}
        {plannedBridge && (
          <Item picture={<PlannedBridge />}>
            <strong>Planned bridge</strong>, roughly where it would stand
          </Item>
        )}
        <Item picture={<Trip />}>
          <strong>Trips</strong> {playing ? "the flood sends" : "this flood would send"} another way
        </Item>
        <Item picture={<Home />}>
          <strong>Homes</strong>: one light for every {peoplePerLight} people
        </Item>
        <Item picture={<RailwayBridge />}>
          <strong>Railway and bridges</strong>. They and the buildings are drawn taller than they are
        </Item>
        {playing && (
          <Item picture={<RaisedGround />}>
            <strong>Raised ground</strong>: minutes the flood adds to trips from homes there. Each line is 1 minute, each
            thick line 5, and it stops at {MAX_MINUTES}. It is not land height.
          </Item>
        )}
      </ul>
      <p>Cars show where trips go, not how many there are. Windows, shops and trees are only decoration.</p>
    </details>
  )
}

function Item({ picture, short, children }: { picture: ReactNode; short?: boolean; children: ReactNode }) {
  return (
    <li className={short ? "short" : undefined}>
      <svg viewBox="0 0 48 32" aria-hidden="true">
        {picture}
      </svg>
      <span>{children}</span>
    </li>
  )
}

// The pictures use the colours of the map and look at things from the same side as its camera does.

/** The outline of a road that runs from the lower left to the upper right. */
const ROAD = "M4 32 L22 4 H31 L25 32 Z"

function ClosedRoad() {
  return (
    <>
      <clipPath id="key-closed">
        <path d={ROAD} />
      </clipPath>
      <g clipPath="url(#key-closed)">
        <rect width="48" height="32" fill="var(--closed)" />
        <path d="M-2 26 38 12M-2 34 38 20M-2 18 38 4M4 40 40 28" stroke="var(--paper)" strokeWidth="3" />
      </g>
      <path d="M14.5 27V17M37.5 27V17" stroke="var(--rail)" strokeWidth="1.6" />
      <rect x="10" y="14.5" width="32" height="7" rx="1" fill="var(--paper)" />
      <path d="M13 21.5l5-7h5l-5 7zM23 21.5l5-7h5l-5 7zM33 21.5l5-7h4v1.4l-4 5.6z" fill="var(--closed)" />
      <circle cx="14.5" cy="12" r="2.1" fill="var(--slowed)" />
      <circle cx="37.5" cy="12" r="2.1" fill="var(--slowed)" />
    </>
  )
}

function SlowedRoad() {
  return (
    <>
      <path d="M0 22Q10 13 24 14T48 10V32H0Z" fill="var(--water)" opacity="0.75" />
      <clipPath id="key-slowed">
        <path d={ROAD} />
      </clipPath>
      <g clipPath="url(#key-slowed)">
        <rect width="48" height="32" fill="var(--slowed)" />
        <path d="M0 28.5h48M0 21.5h48M0 15.5h48M0 10.3h48M0 6h48" stroke="var(--ink)" strokeWidth="2.6" opacity="0.8" />
      </g>
      <path d="M3 19q4-2 8 0M32 24q4-2 8 0M35 16q4-2 8 0" className="ripple" />
    </>
  )
}

function FloodWater() {
  return (
    <>
      <path d="M3 19C5 9 17 6 28 7s18 5 17 12-13 10-24 9S2 25 3 19Z" fill="var(--water)" stroke="var(--glint)" strokeWidth="1.6" />
      <g className="ripple">
        <ellipse cx="18" cy="16" rx="7.5" ry="3.9" />
        <ellipse cx="18" cy="16" rx="3.4" ry="1.7" />
        <ellipse cx="34" cy="21" rx="4.8" ry="2.4" />
        <path d="M27 12q3-1.5 6 0M9 23q3-1.5 6 0" />
      </g>
    </>
  )
}

function Trip() {
  return (
    <>
      <defs>
        <linearGradient id="key-trail">
          <stop offset="0" stopColor="var(--traffic)" stopOpacity="0" />
          <stop offset="1" stopColor="var(--traffic)" />
        </linearGradient>
        <linearGradient id="key-beam">
          <stop offset="0" stopColor="var(--headlight)" stopOpacity="0.95" />
          <stop offset="1" stopColor="var(--headlight)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect y="9" width="48" height="16" fill="var(--asphalt)" />
      <path d="M0 9.8h48M0 24.2h48" stroke="var(--road)" strokeWidth="1" />
      <rect y="15" width="16" height="4" rx="2" fill="url(#key-trail)" />
      <path d="M31 14 48 9.5v15L31 20Z" fill="url(#key-beam)" />
      <rect x="14" y="11.6" width="18" height="10.8" rx="3" fill="var(--paper)" />
      <rect x="18.5" y="13" width="8" height="8" rx="1.6" fill="var(--frame)" />
      <rect x="20.2" y="13" width="3.8" height="8" fill="var(--paper)" />
      <path d="M14.6 13v2.4M14.6 18.6V21" stroke="var(--closed)" strokeWidth="1.8" />
      <path d="M31.4 13v2.4M31.4 18.6V21" stroke="var(--traffic)" strokeWidth="1.8" />
    </>
  )
}

function Home() {
  return (
    <>
      <defs>
        <radialGradient id="key-lamp">
          <stop offset="0" stopColor="#fff" />
          <stop offset="0.25" stopColor="var(--home)" />
          <stop offset="1" stopColor="var(--home)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d="M5 14 19 18V31L5 27Z" fill="color-mix(in srgb, var(--bank) 80%, black)" />
      <path d="M19 18 31 13V26L19 31Z" fill="color-mix(in srgb, var(--bank) 88%, white)" />
      <path d="M5 14 17 9.5 31 13 19 18Z" fill="var(--street)" />
      <path d="M5 14 19 18 31 13" fill="none" stroke="var(--road)" strokeWidth="1" />
      <path d="M8 18.4l3 .9v3l-3-.9zM13.4 20l3 .9v3l-3-.9zM22 20.2l3-1.2v3l-3 1.2z" fill="var(--home)" />
      <path d="M38.5 30V12" stroke="var(--rail)" strokeWidth="1.3" />
      <circle cx="38.5" cy="10.5" r="9" fill="url(#key-lamp)" />
    </>
  )
}

/** Rails that run away from the viewer. */
function Rails() {
  return (
    <>
      <path d="M12 32 21 9h7l9 23Z" fill="var(--railBed)" />
      <path d="M14 28h21M15.6 24h17.8M17 20.6h15M18.4 17.4h12.2" stroke="var(--rail)" strokeWidth="1.2" opacity="0.6" />
      <path d="M16 32 22.6 9M33 32 26.4 9" stroke="var(--rail)" strokeWidth="1.6" />
    </>
  )
}

function RailwayBridge() {
  return (
    <>
      <Rails />
      <path d="M8 17v12M40 17v12" stroke="color-mix(in srgb, var(--deck) 55%, black)" strokeWidth="4" />
      <path d="M0 18Q10 9 24 9t24 9v5.5Q37 14 24 14T0 23.5Z" fill="color-mix(in srgb, var(--deck) 68%, black)" />
      <path d="M0 14.5Q10 5 24 5t24 9.5V19Q38 9.8 24 9.8T0 19Z" fill="var(--deck)" />
      <path d="M0 16.7Q10 7.4 24 7.4t24 9.3" fill="none" stroke="var(--asphalt)" strokeWidth="2.2" />
    </>
  )
}

function PlannedBridge() {
  return (
    <>
      <Rails />
      <path d="M8 17v12M40 17v12" stroke="color-mix(in srgb, var(--planned) 45%, black)" strokeWidth="4" />
      <clipPath id="key-planned">
        <path d="M0 14.5Q10 5 24 5t24 9.5v9Q37 14 24 14T0 23.5Z" />
      </clipPath>
      <g clipPath="url(#key-planned)">
        <rect width="48" height="32" fill="color-mix(in srgb, var(--planned) 42%, black)" />
        <path
          d="M-8 26 12 2M-2 26 18 2M4 26 24 2M10 26 30 2M16 26 36 2M22 26 42 2M28 26 48 2M34 26 54 2M40 26 60 2"
          stroke="var(--planned)"
          strokeWidth="2"
        />
      </g>
      <path d="M0 14.5Q10 5 24 5t24 9.5M0 23.5Q11 14 24 14t24 9.5" fill="none" stroke="var(--planned)" strokeWidth="1.4" />
    </>
  )
}

function RaisedGround() {
  return (
    <>
      <defs>
        <linearGradient id="key-hill" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="var(--delayLow)" />
          <stop offset="1" stopColor="var(--delayHigh)" />
        </linearGradient>
      </defs>
      <path d="M0 29C9 28 14 5 23 5s15 21 25 24v3H0Z" fill="url(#key-hill)" />
      <g fill="none" stroke="var(--contour)">
        <path d="M17.5 11.5q5.5 3 11.5 0M14.8 17q8.5 4.4 17.5 0" strokeWidth="0.9" opacity="0.75" />
        <path d="M11.5 23q11 5.4 24.6 0" strokeWidth="2" />
      </g>
    </>
  )
}
