/**
 * Privacy notice (Data Privacy Act of 2012, RA 10173; plan §12). A DRAFT
 * TEMPLATE for the canteen operator and the Data Protection Officer to review:
 * it is not legal advice, and the parts in [brackets] need their details.
 * Registration stores PRIVACY_NOTICE_VERSION with the consent; bump it
 * whenever this text changes. The version stays in code with the text (D-28);
 * the privacy contact is a canteen setting (§5.9).
 */
import type { Metadata } from "next";
import { Info } from "lucide-react";
import { ProseSection } from "@/components/content/prose-section";
import { CustomerPage } from "@/components/shell/customer-page";
import { loadCanteenInfo } from "@/lib/data/menu";
import { PRIVACY_NOTICE_VERSION } from "@/lib/privacy";

export const metadata: Metadata = {
  title: "Privacy notice",
  description: "How the canteen collects, uses and protects your personal information in CAN2GO.",
};

export default async function PrivacyPage() {
  // the contact is a setting (§5.9); the notice version stays with the text, in code (D-28)
  const info = await loadCanteenInfo();
  return (
    <CustomerPage>
      <article className="mx-auto max-w-2xl px-4 pt-8 pb-14">
        <h1 className="font-display text-3xl font-extrabold">Privacy notice</h1>
        <p className="mt-2 text-sm text-muted">Version {PRIVACY_NOTICE_VERSION}. [Effective date, set by the canteen operator.]</p>

        <div data-testid="draft-note" className="mt-5 flex gap-2.5 rounded-lg bg-amber-tint px-4 py-3 text-amber">
          <Info aria-hidden className="mt-0.5 size-5 shrink-0" />
          <p>
            <strong className="font-semibold">Draft — for review by the canteen operator and the Data Protection Officer.</strong>{" "}
            This template follows the Data Privacy Act of 2012 (RA 10173). It is not legal advice. The parts in
            [brackets] must be filled in and approved before CAN2GO is used with real customers.
          </p>
        </div>

        <div className="mt-8 max-w-prose space-y-8">
          <ProseSection title="Who we are">
            <p>
              CAN2GO is the online ordering system of [name of the canteen], run by [name of the canteen operator]. The
              canteen operator decides how your personal information is used, so under the Data Privacy Act they are
              the <em>personal information controller</em>. [Address of the canteen operator.]
            </p>
          </ProseSection>

          <ProseSection title="What we collect">
            <ul className="list-disc space-y-1.5 pl-5">
              <li>Your full name and email address, and a password. The password is stored scrambled; nobody at the canteen can read it.</li>
              <li>Whether you are a student, faculty or employee, or a visitor.</li>
              <li>Your mobile number and student number, only if you give them. Both are optional.</li>
              <li>Your orders: the dishes, notes, pickup times and pickup numbers, and when each order changed status.</li>
              <li>Payments and credit: how each order was paid, reference numbers for GCash, Maya or bank payments, and the balance of your credit account if the canteen gives you one.</li>
              <li>The messages CAN2GO sends you about your orders.</li>
              <li>Notes the canteen staff keep about you as a customer, for example how you usually pay.</li>
            </ul>
            <p>
              We do not collect your course, year level, grades or a photo of your ID. A student number is the only
              school information we keep, and only if you choose to give it.
            </p>
          </ProseSection>

          <ProseSection title="Why we use it">
            <ul className="list-disc space-y-1.5 pl-5">
              <li>To take your order, prepare it and tell you when it is ready.</li>
              <li>To record how you paid, or what you charged to your credit account and what you still owe.</li>
              <li>To help the staff recognise you at the counter.</li>
              <li>To keep the canteen&apos;s sales and payment records, and to count totals for its reports.</li>
            </ul>
            <p>
              We use it because you agreed to this notice when you created your account, and because we need it to
              fill and record your orders. We do not sell it, and we do not use it for advertising.
            </p>
          </ProseSection>

          <ProseSection title="Who can see it">
            <p>
              Only the canteen owner and staff, and only what they need for their work. Other customers never see your
              details, and you never see theirs. CAN2GO is hosted by service providers that store the data for the
              canteen: Supabase (database and sign-in) and Vercel (the website). [The canteen operator confirms where
              the data is stored.]
            </p>
          </ProseSection>

          <ProseSection title="How long we keep it">
            <p>
              We keep your account details while your account is open. Order and payment records are kept for [number
              of years, set by the canteen operator] as business records. If you ask us to delete your details, we
              remove your name and contact details and keep only the amounts and dates the canteen must keep. We
              can&apos;t do this while your credit account still has a balance.
            </p>
          </ProseSection>

          <ProseSection title="How we protect it">
            <p>
              The site uses an encrypted connection. Only signed-in staff can open the staff pages, and the database
              itself checks who may see each record.
            </p>
          </ProseSection>

          <ProseSection title="Your rights">
            <p>Under the Data Privacy Act you have the right to:</p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>be told how your information is used, as this notice does;</li>
              <li>see the information we hold about you, and get a copy of it;</li>
              <li>have wrong or outdated information corrected (you can edit your profile on My account);</li>
              <li>object to its use, or ask us to delete or block it;</li>
              <li>be paid damages if its misuse harms you; and</li>
              <li>complain to the National Privacy Commission (privacy.gov.ph).</li>
            </ul>
          </ProseSection>

          <ProseSection title="Contact us">
            <p>
              For a question or a request about your information, contact the canteen operator at [email and mobile
              number] or the Data Protection Officer at [email]. You can also ask at the counter. We answer within
              [number] days.
            </p>
            {info && (
              <p data-testid="privacy-contact">
                Privacy contact in the canteen&apos;s settings: <strong className="font-semibold">{info.privacyContact}</strong>.
              </p>
            )}
          </ProseSection>
        </div>
      </article>
    </CustomerPage>
  );
}
