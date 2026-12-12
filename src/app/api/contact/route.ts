import { col, nextId } from "@/lib/db";
import { clientIp } from "@/lib/moderation";

export const dynamic = "force-dynamic";

const clean = (v: unknown, max: number) => String(v || "").trim().slice(0, max);

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  if (b.website) return Response.json({ type: "ok", message: "Thank you! Your message has been sent successfully." }); // honeypot
  const publish = b.kind === "publish";
  const name = clean(b.name, 120);
  let email = clean(b.email, 160);
  let subject = clean(b.subject, 200);
  let message = clean(b.message, 5000);
  let phone = clean(b.phone, 30).replace(/[^\d+\s-]/g, "");
  if (publish) {
    // "Publish your novel" form: one contact field, a WhatsApp number or an email
    const novel = clean(b.novel, 140);
    const contact = clean(b.contact, 160);
    if (contact.includes("@")) email = contact;
    else phone = contact.replace(/[^\d+\s-]/g, "");
    if (!name || !novel || (!email && phone.replace(/\D/g, "").length < 10)) return Response.json({ type: "err", error: "Please fill in your pen name, a WhatsApp number or email, and the novel name." }, { status: 400 });
    subject = `Publishing: ${novel}`;
    message = [`Pen name: ${name}`, phone ? `WhatsApp: ${phone}` : "", email ? `Email: ${email}` : "", `Novel: ${novel}`, b.way ? `Publish as: ${clean(b.way, 60)}` : "", b.sample ? `\n${clean(b.sample, 6000)}` : ""]
      .filter(Boolean)
      .join("\n")
      .slice(0, 8000);
  } else if (!name || !email || !subject || !message) return Response.json({ type: "err", error: "Please fill in all fields." }, { status: 400 });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Response.json({ type: "err", error: "Please enter a valid email address." }, { status: 400 });
  const ip = clientIp(req);
  const c = await col.contact();
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (await c.findOne({ ip_address: ip, created_at: { $gte: start }, kind: publish ? "publish" : { $exists: false } })) {
    return Response.json({ type: "warn", message: "You can only send one message a day. We will get back to you soon." });
  }
  await c.insertOne({
    _id: await nextId("contact"),
    name,
    email,
    subject,
    message,
    ip_address: ip,
    status: "new",
    created_at: new Date(),
    ...(publish ? { kind: "publish" as const, phone, pen_name: name } : {}),
  });
  return Response.json({
    type: "ok",
    message: publish ? "Thank you! We'll get back to you on WhatsApp or email, usually within 2–3 days." : "Thank you! Your message has been sent successfully.",
  });
}
