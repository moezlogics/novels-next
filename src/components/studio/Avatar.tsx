import { thumbUrl } from "@/lib/utils";

export default function Avatar({ src, name, className = "st-ava" }: { src?: string | null; name: string; className?: string }) {
  const u = src ? thumbUrl(src, 200) : "";
  return u ? <img className={className} src={u} alt="" /> : <span className={className}>{(name.trim()[0] || "W").toUpperCase()}</span>;
}
