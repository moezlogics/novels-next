import type { Metadata } from "next";
import { getSettings, siteUrl } from "@/lib/settings";
import { breadcrumb, buildMeta } from "@/lib/seo";
import { whatsappUrl } from "@/lib/utils";
import JsonLd from "@/components/JsonLd";
import PublishForm from "@/components/site/PublishForm";
import { AdZone } from "@/components/ads/AdSlot";

export const revalidate = 3600;

const PATH = "/publish-your-novel/";
// Reach shown on the page and in its description; change here when the numbers grow.
const READERS = "200,000+";
const FOLLOWERS = "54,000+";

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSettings();
  const site = s.site_name || "Kitab Nagri";
  return buildMeta(s, siteUrl(), {
    title: `Publish Your Urdu Novel Online for Free | ${site}`,
    description: `Want to publish your novel? Publish your Urdu novel or afsana on ${site} for free, episode wise or complete, and reach ${READERS} monthly readers.`,
    path: PATH,
  });
}

function faqs(site: string) {
  return [
    {
      q: "How can I publish my Urdu novel online for free?",
      a: `Send your novel to ${site} through the form on this page or on WhatsApp. You can publish it episode wise or as a complete novel. We publish it on our website and promote it on our WhatsApp channels, and it costs you nothing.`,
    },
    {
      q: "Apna novel online publish kaise karein?",
      a: `${site} par apna novel bilkul free publish karwayein. Is page ka form bharein ya WhatsApp par message karein. Novel episode wise bhi publish ho sakta hai aur complete bhi.`,
    },
    {
      q: "کیا کتاب نگری پر ناول شائع کرنا مفت ہے؟",
      a: "جی ہاں۔ ہم لکھاریوں سے کوئی فیس نہیں لیتے، اور قارئین کے لیے بھی تمام ناول مفت ہیں۔",
    },
    {
      q: "Can I publish a novel that isn't finished yet?",
      a: "Yes. Choose episode wise publishing and post each episode as you write it. When the last episode is near, we make the complete novel PDF.",
    },
    {
      q: "Can I publish an afsana or short story?",
      a: `Yes. ${site} publishes novels and afsanay. Send a complete afsana as Text, Word or PDF.`,
    },
    {
      q: "Which file formats can I send?",
      a: "Text, MS Word (.doc or .docx) and PDF. If you send Text or Word, we make the PDF ourselves in our own layout.",
    },
    {
      q: "Is there a fee, and do you pay royalty?",
      a: `There is no fee. Because everything on ${site} is free for readers, we don't charge writers and we don't pay royalty or any payment for novels.`,
    },
    {
      q: "Can I see how many people read my novel?",
      a: "Yes. Every writer we publish gets a writer account that shows views and reads for each novel.",
    },
    {
      q: "How long does it take?",
      a: "We usually reply on WhatsApp or email within 2–3 days.",
    },
  ];
}

export default async function PublishPage() {
  const s = await getSettings();
  const site = s.site_name || "Kitab Nagri";
  const u = siteUrl();
  const wa = s.contact_whatsapp ? whatsappUrl(s.contact_whatsapp) : "";
  const waHref = wa ? `${wa}?text=${encodeURIComponent(`Assalam o Alaikum, I want to publish my novel on ${site}.`)}` : "";
  const qa = faqs(site);
  const desc = `Publish your Urdu novel or afsana on ${site} for free, episode wise or complete.`;

  return (
    <>
      <JsonLd data={{ "@context": "https://schema.org", "@type": "WebPage", "@id": `${u}${PATH}#webpage`, url: `${u}${PATH}`, name: "Publish Your Urdu Novel Online for Free", description: desc, inLanguage: "en", isPartOf: { "@id": `${u}/#website` }, about: { "@id": `${u}/#organization` } }} />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Service",
          "@id": `${u}${PATH}#service`,
          name: "Free Urdu novel publishing",
          serviceType: "Online novel and afsana publishing",
          description: `${desc} Reach ${READERS} monthly website readers and ${FOLLOWERS} WhatsApp channel followers. No fee for writers and free for readers.`,
          url: `${u}${PATH}`,
          provider: { "@id": `${u}/#organization` },
          audience: { "@type": "Audience", audienceType: "Urdu novel and afsana writers" },
          offers: { "@type": "Offer", price: "0", priceCurrency: "PKR" },
        }}
      />
      <JsonLd data={{ "@context": "https://schema.org", "@type": "FAQPage", "@id": `${u}${PATH}#faq`, mainEntity: qa.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) }} />
      <JsonLd data={breadcrumb(u, [{ name: "Publish your novel", path: PATH }])} />

      <section className="static-hero">
        <div className="global-container static-hero__inner">
          <h1 className="static-hero__title">Publish Your Novel Online for Free</h1>
          <p className="static-hero__subtitle">Send us your Urdu novel or afsana, episode wise or complete. We publish it on {site} and take it to our readers.</p>
          <div className="publish-hero-cta">
            <a className="publish-btn" href="#send">
              <i className="fa-solid fa-paper-plane"></i> Send your novel
            </a>
            {waHref ? (
              <a className="publish-btn alt" href={waHref} target="_blank" rel="noopener noreferrer">
                <i className="fa-brands fa-whatsapp"></i> WhatsApp us
              </a>
            ) : null}
          </div>
        </div>
      </section>

      <section className="global-container static-body">
        <AdZone page="other" at="top" />
        <div className="static-card static-card--wide">
          <h2 className="publish-title">Free publishing for Urdu writers</h2>
          <p className="publish-lead">
            {site} supports new and talented writers. If you write novels or afsanay, we publish your work on our website and promote it on our WhatsApp channels, completely free.
          </p>
          <ul className="publish-reach">
            <li>
              <i className="fa-solid fa-globe"></i> Website: <b>{READERS} monthly readers</b>
            </li>
            <li>
              <i className="fa-brands fa-whatsapp"></i> WhatsApp channels: <b>{FOLLOWERS} followers</b>
            </li>
          </ul>
          <p className="publish-ur" lang="ur" dir="rtl">
            اپنا ناول یا افسانہ کتاب نگری پر بالکل مفت شائع کروائیں۔ آپ اپنا ناول قسط وار بھی شائع کر سکتے ہیں اور مکمل بھی، اور ہم اسے اپنی ویب سائٹ اور واٹس ایپ چینلز کے ذریعے قارئین تک پہنچاتے ہیں۔
          </p>
        </div>

        <div className="static-card static-card--wide publish-more">
          <h2 className="publish-title">How to publish your novel</h2>
          <p className="publish-text">There are two ways. Choose the one that suits your novel.</p>
          <div className="publish-two">
            <div className="publish-way">
              <div className="publish-way-head">
                <span className="publish-ic">
                  <i className="fa-solid fa-layer-group"></i>
                </span>
                <h3>1. Episode wise</h3>
              </div>
              <ol className="publish-steps">
                <li>
                  <b>Tell us about your novel</b>
                  <span>Use the form below or message us on WhatsApp.</span>
                </li>
                <li>
                  <b>Get your writer account</b>
                  <span>We make it for you and send the login on WhatsApp.</span>
                </li>
                <li>
                  <b>Post your episodes</b>
                  <span>Put each episode live on the website, right away or on a date and time you choose.</span>
                </li>
                <li>
                  <b>We promote every episode</b>
                  <span>We share your episodes on our WhatsApp channels, so readers keep coming back.</span>
                </li>
                <li>
                  <b>Complete PDF at the end</b>
                  <span>When the last episode is near, we make the complete novel PDF in the {site} layout, publish it and announce it on our channels.</span>
                </li>
              </ol>
            </div>
            <div className="publish-way">
              <div className="publish-way-head">
                <span className="publish-ic">
                  <i className="fa-solid fa-file-lines"></i>
                </span>
                <h3>2. Complete novel or afsana</h3>
              </div>
              <ol className="publish-steps">
                <li>
                  <b>Send your complete work</b>
                  <span>As Text, MS Word (.doc/.docx) or PDF, through WhatsApp.</span>
                </li>
                <li>
                  <b>We make the PDF</b>
                  <span>For Text or Word files we make a professional PDF in the {site} layout. Your own PDF is fine too.</span>
                </li>
                <li>
                  <b>We publish and promote it</b>
                  <span>It goes on the website under your name, and we promote it on all our platforms.</span>
                </li>
                <li>
                  <b>See your readers</b>
                  <span>You get a writer account that shows its views and reads.</span>
                </li>
              </ol>
            </div>
          </div>
        </div>

        <div className="publish-pair">
          <div className="static-card publish-more">
            <h2 className="publish-title">Free for writers and readers</h2>
            <p className="publish-text">Every novel and afsana on {site} is free to read. So:</p>
            <ul className="publish-checks">
              <li>
                <i className="fa-solid fa-check"></i> We don&apos;t charge writers any publishing fee.
              </li>
              <li>
                <i className="fa-solid fa-check"></i> We don&apos;t pay royalty or any payment to writers.
              </li>
              <li>
                <i className="fa-solid fa-check"></i> Readers pay no subscription or reading charges.
              </li>
            </ul>
            <p className="publish-text publish-note">Our publishing program runs on a non-profit basis. The goal is to take your writing to as many readers as possible.</p>
          </div>
          <div className="static-card publish-more">
            <h2 className="publish-title">Have a printed book? (optional)</h2>
            <p className="publish-text">If your novel has a hard copy, we can list it on our store.</p>
            <ul className="publish-checks">
              <li>
                <i className="fa-solid fa-check"></i> A Buy Now button on your novel&apos;s page, and promotion on our platforms.
              </li>
              <li>
                <i className="fa-solid fa-check"></i> We forward every order&apos;s details to you. You confirm, pack and send it by courier.
              </li>
              <li>
                <i className="fa-solid fa-check"></i> No platform fee and no commission. The full amount of each order is yours.
              </li>
            </ul>
          </div>
        </div>

        <div className="static-card static-card--wide publish-card publish-more" id="send">
          <div className="publish-intro">
            <h2 className="publish-title">Send your novel</h2>
            <p className="publish-text">Fill in four things and we&apos;ll get back to you on WhatsApp or email, usually within 2–3 days. For a complete novel, send the file on WhatsApp.</p>
            {waHref ? (
              <a className="publish-wa" href={waHref} target="_blank" rel="noopener noreferrer">
                <i className="fa-brands fa-whatsapp"></i> Message us on WhatsApp
              </a>
            ) : null}
          </div>
          <div className="publish-form">
            <PublishForm />
          </div>
        </div>

        <div className="static-card static-card--wide publish-more">
          <h2 className="publish-title">Questions writers ask</h2>
          <dl className="publish-faq">
            {qa.map((f) => {
              const ur = /[؀-ۿ]/.test(f.q);
              return (
                <div key={f.q} lang={ur ? "ur" : undefined} dir={ur ? "rtl" : undefined} className={ur ? "publish-faq-ur" : undefined}>
                  <dt>{f.q}</dt>
                  <dd>{f.a}</dd>
                </div>
              );
            })}
          </dl>
        </div>
        <AdZone page="other" at="bottom" />
      </section>
    </>
  );
}
