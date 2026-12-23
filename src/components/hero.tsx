"use client"

import Link from "next/link"
import { ArrowRight, CreditCard, ShieldCheck } from "lucide-react"
import { useRef } from "react"

const sceneLayers = ["sky", "far", "lights", "mid", "fore"] as const
const markets = [
  ["Balogun", "Lagos Island"],
  ["Alaba International", "Ojo"],
  ["Computer Village", "Ikeja"],
  ["Ariaria", "Aba"],
  ["Wuse Market", "Abuja"],
  ["Onitsha Main Market", "Anambra"],
  ["Kantangua", "Kano"],
  ["Oshodi", "Lagos"],
  ["Dugbe", "Ibadan"],
  ["Relief Market", "Owerri"],
] as const

export function Hero() {
  const sceneRef = useRef<HTMLDivElement>(null)

  const moveScene = (event: React.PointerEvent<HTMLDivElement>) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const target = sceneRef.current
    if (!target) return
    const bounds = target.getBoundingClientRect()
    target.style.setProperty("--px", String((event.clientX - bounds.left) / bounds.width - 0.5))
    target.style.setProperty("--py", String((event.clientY - bounds.top) / bounds.height - 0.5))
  }

  return (
    <section className="muse-hero" id="top" ref={sceneRef} onPointerMove={moveScene}
      onPointerLeave={() => {
        sceneRef.current?.style.setProperty("--px", "0")
        sceneRef.current?.style.setProperty("--py", "0")
      }}>
      <div className="muse-scene" aria-hidden="true">
        {sceneLayers.map((layer) => (
          <div key={layer} className={`muse-scene-layer muse-scene-${layer}`}>
            {/* The five SVG layers are extracted from the approved Muse market scene. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/muse/market-${layer}.svg`} alt="" />
          </div>
        ))}
        <div className="muse-scene-scrim" />
      </div>
      <div className="muse-wrap muse-hero-inner">
        <div className="muse-hero-copy">
          <h1>Every market.<br /><span>One basket.<svg viewBox="0 0 300 22" preserveAspectRatio="none" aria-hidden="true"><path d="M4 16 C 80 6, 190 20, 296 9" /></svg></span></h1>
          <p>An ankara dress, a new phone, something nice for the house. Shop independent Nigerian vendors from wherever you are, <strong>without entering a single bus</strong>.<span className="muse-hero-more"> Marketa brings different sellers together in one basket with one secure checkout, and you always see exactly who you are buying from.</span></p>
          <div className="muse-hero-ctas">
            <Link className="muse-button muse-button-gold" href="/products">Start shopping <ArrowRight size={18} /></Link>
            <Link className="muse-button muse-button-outline" href="/#how">How one basket works</Link>
          </div>
          <ul className="muse-hero-notes">
            <li><ShieldCheck size={17} /> Approved vendors</li>
            <li><CreditCard size={17} /> Secure Paystack checkout</li>
          </ul>
        </div>
      </div>
      <div className="muse-market-marquee" aria-label="Nigerian markets and locations">
        <div className="muse-market-track">
          {[false, true].map((duplicate) => (
            <div className="muse-market-group" aria-hidden={duplicate || undefined} key={String(duplicate)}>
              {markets.map(([market, location]) => (
                <span className="muse-market-item" key={market}>{market} <em>{location}</em></span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
