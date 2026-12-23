import type { Metadata } from "next"
import Image from "next/image"

export const metadata: Metadata = { title: "Sell on Marketa", description: "Open your stall to the whole country. Apply to sell on Marketa." }

export default function SellWithUsPage() { return (<main className="rd3 sell" aria-label="Sell on Marketa">
  <div className="sell-hero">
    <div className="sell-lights" aria-hidden="true">
      <svg viewBox="0 0 1440 74" preserveAspectRatio="none">
        <path d="M-20 6 Q360 66 720 22 Q1080 66 1460 2" fill="none" stroke="#0a2e16" strokeWidth="2.6"></path>
        <g>
          <circle cx="120" cy="26" r="12" fill="#f2b705" opacity=".2"></circle><circle cx="120" cy="26" r="3.8" fill="#ffe3a1"></circle>
          <circle cx="300" cy="40" r="12" fill="#f2b705" opacity=".2"></circle><circle cx="300" cy="40" r="3.8" fill="#ffe3a1"></circle>
          <circle cx="500" cy="38" r="12" fill="#f2b705" opacity=".2"></circle><circle cx="500" cy="38" r="3.8" fill="#ffe3a1"></circle>
          <circle cx="720" cy="27" r="12" fill="#f2b705" opacity=".2"></circle><circle cx="720" cy="27" r="3.8" fill="#ffe3a1"></circle>
          <circle cx="940" cy="38" r="12" fill="#f2b705" opacity=".2"></circle><circle cx="940" cy="38" r="3.8" fill="#ffe3a1"></circle>
          <circle cx="1140" cy="40" r="12" fill="#f2b705" opacity=".2"></circle><circle cx="1140" cy="40" r="3.8" fill="#ffe3a1"></circle>
          <circle cx="1320" cy="24" r="12" fill="#f2b705" opacity=".2"></circle><circle cx="1320" cy="24" r="3.8" fill="#ffe3a1"></circle>
        </g>
      </svg>
    </div>
    <div className="wrap sell-hero-in">
      <div className="pv-in">
        <span className="awning" aria-hidden="true"><svg viewBox="0 0 76 20"><path className="a1" d="M8 2h10l-4 12H2z"></path><path className="a2" d="M18 2h10l-2 12H14z"></path><path className="a1" d="M28 2h10v12H26z"></path><path className="a2" d="M38 2h10l2 12H38z"></path><path className="a1" d="M48 2h10l4 12H50z"></path><path className="a2" d="M58 2h10l6 12H62z"></path><circle className="a1" cx="8" cy="14" r="6"></circle><circle className="a2" cx="20" cy="14" r="6"></circle><circle className="a1" cx="32" cy="14" r="6"></circle><circle className="a2" cx="44" cy="14" r="6"></circle><circle className="a1" cx="56" cy="14" r="6"></circle><circle className="a2" cx="68" cy="14" r="6"></circle></svg></span>
        <h1 id="sellTitle" tabIndex={-1}>Open your stall to <em>the whole country.</em></h1>
        <p className="lede">You already know how to sell. Marketa puts your shop in front of shoppers across Nigeria, with your name on every listing and <strong>one secure checkout</strong> for the whole basket. No chasing separate transfers, and no pretending to be a warehouse.</p>
        <div className="sell-ctas">
          <a className="btn btn-primary" href="/sell-with-us/apply">Apply to sell
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6"></path></svg></a>
          <button className="btn btn-ghost" id="sellHowBtn" type="button">See how it works</button>
        </div>
        <ul className="sell-notes">
          <li><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"></path><path d="m9 12 2 2 4-4"></path></svg>Vendor checks</li>
          <li><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"></rect><circle cx="12" cy="12" r="2"></circle><path d="M6 12h.01M18 12h.01"></path></svg>Secure Paystack payments</li>
          <li><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"></path><path d="m3.3 7 8.7 5 8.7-5"></path><path d="M12 22V12"></path></svg>Order details</li>
        </ul>
      </div>

      <div className="store-preview pv-in" aria-label="Preview of your Marketa storefront">
        <div className="sp-awning" aria-hidden="true"></div>
        <span className="sp-tag" aria-hidden="true">Your stall</span>
        <div className="sp-body">
          <span className="sp-label">Your storefront preview</span>
          <p className="sp-name" style={{"margin": "0"}}>Your store name
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" fill="currentColor" stroke="none" opacity=".16"></circle><path d="m8.5 12.2 2.4 2.4 4.6-4.9"></path></svg></p>
          <p className="sp-where" style={{"marginBottom": "0"}}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"></path><circle cx="12" cy="10" r="3"></circle></svg>
            Your city, Nigeria</p>
          <div className="sp-grid">
            <div className="sp-item"><Image src="/muse/seller-preview-1.jpg" alt="Woman wearing a blue and green Ankara print dress" width="200" height="184" /><b>Ankara dress</b><span>Your price</span></div>
            <div className="sp-item"><Image src="/muse/seller-preview-2.jpg" alt="Black wireless earbuds beside their charging case" width="200" height="184" /><b>Wireless earbuds</b><span>Your price</span></div>
            <div className="sp-item"><Image src="/muse/seller-preview-3.jpg" alt="Tan structured leather office bag on a table" width="200" height="184" /><b>Leather bag</b><span>Your price</span></div>
          </div>
          <div className="sp-foot">
            <span className="sp-open">Open for orders</span>
            <span>Named on every listing</span>
          </div>
        </div>
      </div>
    </div>
  </div>

  <section className="sell-section wrap" aria-label="Why sell on Marketa">
    <div className="sell-benefits-grid">
      <div className="sell-benefits-head">
        <span className="awning" aria-hidden="true"><svg viewBox="0 0 76 20"><path className="a1" d="M8 2h10l-4 12H2z"></path><path className="a2" d="M18 2h10l-2 12H14z"></path><path className="a1" d="M28 2h10v12H26z"></path><path className="a2" d="M38 2h10l2 12H38z"></path><path className="a1" d="M48 2h10l4 12H50z"></path><path className="a2" d="M58 2h10l6 12H62z"></path><circle className="a1" cx="8" cy="14" r="6"></circle><circle className="a2" cx="20" cy="14" r="6"></circle><circle className="a1" cx="32" cy="14" r="6"></circle><circle className="a2" cx="44" cy="14" r="6"></circle><circle className="a1" cx="56" cy="14" r="6"></circle><circle className="a2" cx="68" cy="14" r="6"></circle></svg></span>
        <h2>Why sellers open a stall here</h2>
        <p>Marketa is a market, not a warehouse. Shoppers come to buy from independent Nigerian vendors, and every listing says exactly who is selling. That is good for honest shops.</p>
      </div>
      <ul className="benefit-list">
        <li>
          <span className="b-ic"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M3 12h18"></path><path d="M12 3a14.5 14.5 0 0 1 0 18 14.5 14.5 0 0 1 0-18z"></path></svg></span>
          <div><b>Reach shoppers across Nigeria</b><span>Your products sit in the same market shoppers browse for phones, fashion, beauty, food and home things, wherever they are in the country.</span></div>
        </li>
        <li>
          <span className="b-ic"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m2 7 4.4-4h11.2L22 7"></path><path d="M2 7v3a3 3 0 0 0 6 0 3 3 0 0 0 4 0 3 3 0 0 0 4 0 3 3 0 0 0 6 0V7"></path><path d="M4 13v8h16v-8"></path><path d="M9 21v-5h6v5"></path></svg></span>
          <div><b>Your own storefront</b><span>Your store name, your location and your products in one place. Shoppers can browse only your goods, and your name stays on everything you sell.</span></div>
        </li>
        <li>
          <span className="b-ic"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"></rect><circle cx="12" cy="12" r="2"></circle><path d="M6 12h.01M18 12h.01"></path></svg></span>
          <div><b>Secure Paystack payments</b><span>Shoppers pay once at checkout through Paystack, even when their basket mixes several vendors. Card details never go to the vendor.</span></div>
        </li>
        <li>
          <span className="b-ic"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"></path><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"></path></svg></span>
          <div><b>Clear order details</b><span>When an order comes in, you know what to pack. Your vendor dashboard keeps the confirmed order and its details in one place.</span></div>
        </li>
        <li>
          <span className="b-ic"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"></path><path d="m9 12 2 2 4-4"></path></svg></span>
          <div><b>Vendor checks build trust</b><span>Sellers are approved before they list. Shoppers can see who they are buying from, and serious sellers stand out from anonymous listings.</span></div>
        </li>
      </ul>
    </div>
  </section>

  <section className="sell-section wrap" id="sellHow" aria-label="How selling on Marketa works">
    <div className="sell-how-panel">
      <span className="awning" aria-hidden="true"><svg viewBox="0 0 76 20"><path className="a1" d="M8 2h10l-4 12H2z"></path><path className="a2" d="M18 2h10l-2 12H14z"></path><path className="a1" d="M28 2h10v12H26z"></path><path className="a2" d="M38 2h10l2 12H38z"></path><path className="a1" d="M48 2h10l4 12H50z"></path><path className="a2" d="M58 2h10l6 12H62z"></path><circle className="a1" cx="8" cy="14" r="6"></circle><circle className="a2" cx="20" cy="14" r="6"></circle><circle className="a1" cx="32" cy="14" r="6"></circle><circle className="a2" cx="44" cy="14" r="6"></circle><circle className="a1" cx="56" cy="14" r="6"></circle><circle className="a2" cx="68" cy="14" r="6"></circle></svg></span>
      <div className="sec-head">
        <h2>How it works</h2>
        <p className="sec-note">Four steps from application to your first orders. Nothing goes live until your shop has been checked and you know exactly how selling here works.</p>
      </div>
      <div className="sell-steps">
        <div className="sell-step">
          <span className="num">1</span>
          <h3>Apply to sell</h3>
          <p>Tell us about your store: what you sell, where you are based, and how shoppers can reach you. It takes a few minutes.</p>
        </div>
        <div className="sell-step">
          <span className="num">2</span>
          <h3>Vendor checks</h3>
          <p>We check your identity and business details before you list. Nothing goes live until your shop has been approved.</p>
        </div>
        <div className="sell-step">
          <span className="num">3</span>
          <h3>Build your catalogue</h3>
          <p>Add your products with clear photos, honest descriptions and your prices. Commission and payout details are confirmed during onboarding, before you list.</p>
        </div>
        <div className="sell-step">
          <span className="num">4</span>
          <h3>Fulfil your orders</h3>
          <p>Pack and ship your goods when orders come in. Shoppers pay securely through Paystack.</p>
        </div>
      </div>
    </div>
  </section>

  <section className="sell-section wrap" aria-label="Requirements and what you get">
    <span className="awning" aria-hidden="true"><svg viewBox="0 0 76 20"><path className="a1" d="M8 2h10l-4 12H2z"></path><path className="a2" d="M18 2h10l-2 12H14z"></path><path className="a1" d="M28 2h10v12H26z"></path><path className="a2" d="M38 2h10l2 12H38z"></path><path className="a1" d="M48 2h10l4 12H50z"></path><path className="a2" d="M58 2h10l6 12H62z"></path><circle className="a1" cx="8" cy="14" r="6"></circle><circle className="a2" cx="20" cy="14" r="6"></circle><circle className="a1" cx="32" cy="14" r="6"></circle><circle className="a2" cx="44" cy="14" r="6"></circle><circle className="a1" cx="56" cy="14" r="6"></circle><circle className="a2" cx="68" cy="14" r="6"></circle></svg></span>
    <div className="sec-head">
      <h2>Before you apply</h2>
      <p className="sec-note">No surprises. Here is what we ask of sellers, and what your shop gets in return.</p>
    </div>
    <div className="sell-two">
      <div className="sell-panel">
        <h3>What we ask of you</h3>
        <p className="panel-note">A short checklist. If you can tick these off in your head, you are ready to apply.</p>
        <ul className="check-list">
          <li><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5"></path></svg><span><b>You sell from Nigeria.</b> Marketa is built for independent Nigerian sellers and businesses.</span></li>
          <li><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5"></path></svg><span><b>Your ID and business details are ready.</b> We check them during vendor verification. </span></li>
          <li><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5"></path></svg><span><b>Your products are authentic.</b> What shoppers order is what they get, described honestly with clear photos.</span></li>
          <li><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5"></path></svg><span><b>You can fulfil orders reliably.</b> You pack and ship your own goods, and keep shoppers updated along the way.</span></li>
          <li><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5"></path></svg><span><b>You agree to the seller policies.</b> Fair pricing, honest listings and proper care when something goes wrong.</span></li>
        </ul>
      </div>
      <div className="sell-panel green">
        <h3>What your shop gets</h3>
        <p className="panel-note">The parts of selling that are hard to build alone, handled in one place.</p>
        <ul className="check-list">
          <li><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5"></path></svg><span><b>A storefront of your own,</b> with your name, location and products together.</span></li>
          <li><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5"></path></svg><span><b>Listings that name you,</b> with category and location on every product.</span></li>
          <li><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5"></path></svg><span><b>A verified badge</b> once your checks are complete, so shoppers know you are approved.</span></li>
          <li><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5"></path></svg><span><b>Secure checkout through Paystack,</b> shared with other vendors in one basket.</span></li>
          <li><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5"></path></svg><span><b>Order details</b> that keep you and your shoppers on the same page.</span></li>
        </ul>
      </div>
    </div>
    <div className="fees-note">
      <span className="b-ic"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M12 16v-4M12 8h.01"></path></svg></span>
      <div>
        <b>About commission and payouts</b>
        <p>Commission and payout details are confirmed during onboarding, before you list anything. You will know exactly how selling on Marketa works for your shop before you commit, and you can ask us anything at that stage.</p>
      </div>
    </div>
  </section>

  <section className="sell-section wrap" aria-label="Seller questions">
    <span className="awning" aria-hidden="true"><svg viewBox="0 0 76 20"><path className="a1" d="M8 2h10l-4 12H2z"></path><path className="a2" d="M18 2h10l-2 12H14z"></path><path className="a1" d="M28 2h10v12H26z"></path><path className="a2" d="M38 2h10l2 12H38z"></path><path className="a1" d="M48 2h10l4 12H50z"></path><path className="a2" d="M58 2h10l6 12H62z"></path><circle className="a1" cx="8" cy="14" r="6"></circle><circle className="a2" cx="20" cy="14" r="6"></circle><circle className="a1" cx="32" cy="14" r="6"></circle><circle className="a2" cx="44" cy="14" r="6"></circle><circle className="a1" cx="56" cy="14" r="6"></circle><circle className="a2" cx="68" cy="14" r="6"></circle></svg></span>
    <div className="sec-head">
      <h2>Questions sellers ask</h2>
      <p className="sec-note">Straight answers, including the ones about money. Anything else, ask us during onboarding.</p>
    </div>
    <div className="faq-list" id="sellFaq">
      <details className="faq-item">
        <summary className="faq-q">Who can sell on Marketa?
          <span className="faq-ic"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14M5 12h14"></path></svg></span></summary>
        <div className="faq-a" id="faq-a1" role="region"><div><p>Independent sellers and businesses based in Nigeria, selling authentic products they can pack and ship reliably. Every seller is checked and approved before listing, and your store name appears on everything you sell.</p></div></div>
      </details>
      <details className="faq-item">
        <summary className="faq-q">What do I need to apply?
          <span className="faq-ic"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14M5 12h14"></path></svg></span></summary>
        <div className="faq-a" id="faq-a2" role="region"><div><p>Your store name, what you sell, where you are based, and contact details we can reach you on. Have your ID and business details ready for the vendor checks. </p></div></div>
      </details>
      <details className="faq-item">
        <summary className="faq-q">How much does it cost to sell?
          <span className="faq-ic"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14M5 12h14"></path></svg></span></summary>
        <div className="faq-a" id="faq-a3" role="region"><div><p>Commission and payout details are confirmed during onboarding, before you list anything. That way you hear the full picture for your shop and can decide with clear eyes, rather than guessing from a headline figure.</p></div></div>
      </details>
      <details className="faq-item">
        <summary className="faq-q">How do payments work?
          <span className="faq-ic"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14M5 12h14"></path></svg></span></summary>
        <div className="faq-a" id="faq-a4" role="region"><div><p>Shoppers pay once at checkout through Paystack, even when their basket holds items from several vendors. Their card details are never shared with vendors. How and when you are paid out is confirmed with you during onboarding.</p></div></div>
      </details>

      <details className="faq-item">
        <summary className="faq-q">What can I sell?
          <span className="faq-ic"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14M5 12h14"></path></svg></span></summary>
        <div className="faq-a" id="faq-a6" role="region"><div><p>The market covers electronics, computing, fashion, beauty, food and groceries, and home and living. Whatever you sell must be authentic, described honestly, and priced clearly. If you are unsure whether your products fit, tell us in your application.</p></div></div>
      </details>
      <details className="faq-item">
        <summary className="faq-q">What happens after I apply?
          <span className="faq-ic"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14M5 12h14"></path></svg></span></summary>
        <div className="faq-a" id="faq-a7" role="region"><div><p>We review your application and run the vendor checks, then contact you on the email and phone number you provided. We may ask for a little more information along the way. Once approved, onboarding covers your catalogue, commission and payout details before your shop goes live.</p></div></div>
      </details>
    </div>
  </section>

  <section className="sell-cta" aria-label="Apply to sell on Marketa">
    <div className="wrap in">
      <span className="awning" aria-hidden="true"><svg viewBox="0 0 76 20"><path className="a1" d="M8 2h10l-4 12H2z"></path><path className="a2" d="M18 2h10l-2 12H14z"></path><path className="a1" d="M28 2h10v12H26z"></path><path className="a2" d="M38 2h10l2 12H38z"></path><path className="a1" d="M48 2h10l4 12H50z"></path><path className="a2" d="M58 2h10l6 12H62z"></path><circle className="a1" cx="8" cy="14" r="6"></circle><circle className="a2" cx="20" cy="14" r="6"></circle><circle className="a1" cx="32" cy="14" r="6"></circle><circle className="a2" cx="44" cy="14" r="6"></circle><circle className="a1" cx="56" cy="14" r="6"></circle><circle className="a2" cx="68" cy="14" r="6"></circle></svg></span>
      <h2>Ready to open <em>your stall?</em></h2>
      <p>Tell us about your shop and we will take it from there, starting with the vendor checks. Your regulars will still find you. Now the rest of the country can too.</p>
      <a className="btn" href="/sell-with-us/apply">Apply to sell
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6"></path></svg></a>
    </div>
  </section>

  <div className="sell-sticky">
    <div className="ss-text"><span className="ss-label">Sell on Marketa</span><span className="ss-value">Open your stall</span></div>
    <a className="ss-btn" href="/sell-with-us/apply">Apply to sell
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6"></path></svg></a>
  </div>
<div className="rd3-vendor-login">Already selling with us? <a href="/vendor/login">Sign in</a></div></main>) }
