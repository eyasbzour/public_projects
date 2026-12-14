import { Capacitor } from '@capacitor/core'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useFmt } from '../lib/i18n'
import { useBack } from './hooks'
import { writeWord, type Step } from './pencil'

/*
 * The word دَفْـتَر as tools/icon/icon.html sets it: Amiri Bold outlines on a 1000-unit wide box.
 * The letters keep their thick and thin shapes; what moves is a mask of plain strokes along the
 * path the pencil takes, wide enough to uncover the letter under them.
 */
const LETTERS = [
  'M857 522Q843 516 852 492Q856 480 860 470Q865 460 869 451Q877 435 891 442Q977 492 996 586Q1000 611 1000 633Q1000 655 993 674Q986 697 972 702Q898 732 847 735Q770 740 792 652Q796 634 805 634Q812 634 817 642Q822 651 880 644Q938 637 970 621Q960 568 857 522Z', // د
  'M645 412Q666 412 680 426Q735 483 735 578Q735 634 715 660Q659 733 574 731Q558 731 552 709Q547 688 552 669Q557 648 574 647Q662 641 701 604Q699 581 696 577Q692 572 687 581Q674 603 652 608Q584 625 580 573Q574 512 597 462Q620 412 645 412ZM628 498Q612 498 610 528Q615 530 622 530Q628 531 637 530Q653 528 657 522Q641 498 628 498Z', // ف
  'M445 731Q431 729 427 713L418 682Q412 655 435 649Q438 648 448 648Q458 647 475 649Q511 651 546 649Q579 647 586 648Q603 652 603 672Q603 675 603 677Q603 679 602 682L593 713Q587 729 575 731Q510 735 445 731Z', // the stretched join
  'M397 512Q398 519 400 534Q401 549 404 571Q409 615 419 629Q430 644 450 648Q469 652 473 670Q475 674 474 680Q473 686 471 696Q462 731 446 731Q368 731 368 598Q341 652 283 652Q246 652 239 617Q234 588 245 576Q262 557 277 567Q281 570 283 572Q322 574 338 562Q354 549 368 509Q372 494 384 496Q395 498 397 512Z', // ت
  'M8 827Q-2 819 1 810Q3 801 18 804Q85 818 130 801Q221 766 258 697Q258 685 222 636Q218 630 220 622L239 551Q251 510 275 562Q307 633 290 713Q279 761 237 812Q195 864 151 869Q79 877 8 827Z', // ر
  'M929 6Q938 0 946 2Q953 4 949 19L943 41Q939 52 925 60L790 139Q785 142 781 142Q772 141 770 128V116Q772 105 785 96Z', // fatha on د
  'M580 33Q582 30 585 26Q587 23 589 20Q614 -15 653 10Q658 13 659 15Q689 38 691 70Q693 110 666 129Q646 143 619 140Q617 140 614 140Q612 140 610 140Q563 132 568 77Q568 74 568 72Q569 69 569 66Q572 47 580 33ZM658 88Q678 82 658 61Q642 46 621 46Q595 45 594 68Q594 84 605 88Q629 96 658 88Z', // sukun on ف
  'M399 6Q407 0 416 2Q423 4 418 19L412 41Q409 52 395 60L259 139Q254 142 250 142Q241 141 240 128V116Q241 105 254 96Z', // fatha on ت
]
const DOTS = {
  feh: 'M613 286Q617 281 625 283Q639 288 652 296Q664 303 676 313Q681 318 678 325L644 378Q640 385 632 380Q625 374 582 348Q574 344 579 336Z',
  teh: 'M384 322Q388 316 396 318Q409 323 423 331Q436 339 447 348Q452 354 449 361L416 414Q410 421 403 415Q400 412 391 406Q382 400 366 392L343 429Q338 436 331 430Q327 428 314 420Q302 412 280 399Q272 395 278 387L311 337Q316 332 323 334Q344 341 362 354Z',
}
const PEN = [
  { name: 'dal', width: 124, d: 'M858 470C930 505 987 570 985 640C984 690 900 692 785 690' },
  // ف, ت and ر join, so the pencil never lifts between them
  { name: 'word', width: 108, d: 'M664 560C628 574 594 558 594 520C594 470 618 452 648 452C690 452 696 540 696 590C696 655 640 690 570 690H450C396 690 388 610 380 500C376 590 335 612 300 610C270 608 255 590 252 560C262 620 278 695 230 762C185 822 95 858 -15 808' },
  { name: 'fatha-dal', width: 120, d: 'M945 -10L765 145' },
  { name: 'sukun', width: 76, d: 'M640 24C570 20 575 118 630 116C700 116 700 30 625 24' },
  { name: 'fatha-teh', width: 120, d: 'M415 -10L235 145' },
]
/** The order it is written in, for how long, and the lift before each. ت has two dots, so two dabs. */
const STEPS: Step[] = [
  { name: 'dal', ms: 500, lift: 0 },
  { name: 'word', ms: 1350, lift: 150 },
  { name: 'teh-right', ms: 80, lift: 170, dab: [408, 367] },
  { name: 'teh-left', ms: 80, lift: 90, dab: [322, 383] },
  { name: 'feh', ms: 80, lift: 170, dab: [629, 333] },
  { name: 'fatha-dal', ms: 150, lift: 190 },
  { name: 'sukun', ms: 240, lift: 200 },
  { name: 'fatha-teh', ms: 150, lift: 200 },
]

const OPENED_KEY = 'daftar.opened'
/** On Android the splash itself is the Opening's cover. */
const SPLASH_IS_COVER = Capacitor.getPlatform() === 'android'
const still = matchMedia('(prefers-reduced-motion: reduce)').matches
/** The very first start on this device, which gets the full-screen Opening. */
export const firstOpen = (() => {
  try { return !still && localStorage.getItem(OPENED_KEY) == null } catch { return false }
})()
let written = still || firstOpen // the header's is written once per launch, and not after the Opening

/** The finished word. `id` keeps its mask apart from another copy on the page. */
export function Word({ id, ref }: { id: string; ref?: React.Ref<SVGSVGElement> }) {
  const { t } = useFmt()
  return (
    <svg ref={ref} className="wordmark" viewBox="0 0 1000 871" role="img" aria-label={t('app.name')}>
      <mask id={`${id}-pen`} maskUnits="userSpaceOnUse" x="-20" y="-20" width="1040" height="911">
        {PEN.map((p) => <path key={p.name} data-step={p.name} d={p.d} strokeWidth={p.width} fill="none" stroke="#fff" strokeLinejoin="round" />)}
      </mask>
      <clipPath id={`${id}-right`}><rect x="363" y="280" width="120" height="170" /></clipPath>
      <clipPath id={`${id}-left`}><rect x="240" y="280" width="123.5" height="170" /></clipPath>
      <g mask={`url(#${id}-pen)`}>{LETTERS.map((d) => <path key={d} d={d} />)}</g>
      <path data-step="feh" d={DOTS.feh} />
      <path data-step="teh-right" d={DOTS.teh} clipPath={`url(#${id}-right)`} />
      <path data-step="teh-left" d={DOTS.teh} clipPath={`url(#${id}-left)`} />
    </svg>
  )
}

/** Daftar's name in the header, or over a wide window's menu, which a pencil writes once per launch. */
export function Wordmark() {
  const ref = useRef<SVGSVGElement>(null)
  const [write] = useState(() => !written)
  useLayoutEffect(() => {
    written = true
    if (write) return writeWord(ref.current!, STEPS, { speed: 1.6, small: true, wait: 250 })
  }, [write])
  return <Word id="header" ref={ref} />
}

/**
 * The first start: the green splash is the notebook's cover, which opens on a ruled page (on Android
 * the splash itself does, in MainActivity; elsewhere a cover drawn here); the
 * pencil writes the name there, and the word moves to its place in the header as the page fades.
 * A tap or Back goes straight to that last part.
 */
export function Opening({ onDone }: { onDone: () => void }) {
  const { t } = useFmt()
  const root = useRef<HTMLButtonElement>(null)
  const leave = useRef(() => {})
  useBack(true, () => leave.current())
  useEffect(() => {
    try { localStorage.setItem(OPENED_KEY, '1') } catch { /* it shows again next time */ }
    const el = root.current!
    const word = el.querySelector<SVGSVGElement>('.opening-word .wordmark')!
    const header = document.querySelector<SVGSVGElement>('.top .wordmark, .tabs .wordmark')
    if (header) header.style.visibility = 'hidden'
    el.focus({ preventScroll: true })
    let leaving = false
    let stop = () => {}
    const show = () => { word.parentElement!.style.visibility = '' }
    const write = () => {
      stop = writeWord(word, STEPS, { speed: 1.35, wait: 600, onDone: () => leave.current() })
      show()
    }
    if (SPLASH_IS_COVER) window.addEventListener('coveropen', write, { once: true }) // from MainActivity
    else write()
    leave.current = () => {
      if (leaving) return
      leaving = true
      window.removeEventListener('coveropen', write)
      stop()
      show()
      el.classList.add('is-leaving')
      const [a, b] = [word.getBoundingClientRect(), header?.getBoundingClientRect()]
      const to = b ? `translate(${b.left - a.left}px, ${b.top - a.top}px) scale(${b.width / a.width})` : 'none'
      word.animate({ transform: ['none', to] }, { duration: 560, easing: 'cubic-bezier(0.77, 0, 0.175, 1)', fill: 'forwards' })
        .finished.then(onDone, () => {}) // cancelled when it is taken off the page
    }
    return () => { window.removeEventListener('coveropen', write); stop(); if (header) header.style.visibility = '' }
  }, [onDone])
  return (
    <button ref={root} className="opening" aria-label={t('opening.skip')} onClick={() => leave.current()}>
      <span className="opening-page" />
      {/* nothing on the page until the pencil starts */}
      <span className="opening-word" style={SPLASH_IS_COVER ? { visibility: 'hidden' } : undefined}><Word id="opening" /></span>
      {!SPLASH_IS_COVER && <span className="opening-cover"><Word id="cover" /></span>}
    </button>
  )
}
