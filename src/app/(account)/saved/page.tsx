import AcctTopNav from "@/components/account/TopNav";
import SavedList from "@/components/account/SavedList";
import { AdZone } from "@/components/ads/AdSlot";

export const metadata = { title: { absolute: "Saved novels" }, robots: "noindex, nofollow" };

/** Novels the reader saved for later (this browser, and their account when signed in). */
export default function SavedPage() {
  return (
    <>
      <AcctTopNav title="Saved novels" />
      <div className="acct-app-shell saved-page">
        <SavedList />
        <AdZone page="other" at="bottom" />
      </div>
    </>
  );
}
