// Single source of the public legal texts, for the app as it is since 2026-12-22: free, no accounts, one-time Deep
// Dive purchases (DECISIONS D8, D9). Served as HTML by legal.ts. Change them when the app changes what it stores.
// Format: a small markdown subset (#, ##, ### headings, "- " bullets, paragraphs, **bold**).
// Square-bracket placeholders must be filled in by the owner. legal.ts fills [OWNER NAME], [OWNER ADDRESS] and
// [CONTACT EMAIL] from api secrets: never write them here, the repository is public.
// Lines starting with "[VERIFY:" are notes for the owner/counsel and must be removed before publication.

export const LEGAL_DRAFT_BANNER = "DRAFT - requires legal review before publication";

export interface LegalDocument {
  slug: "privacy" | "terms";
  title: string;
  markdown: string;
}

const privacyMarkdown = `
# Thesis Privacy Policy

**${LEGAL_DRAFT_BANNER}**

Effective date: [EFFECTIVE DATE]. Last updated: [LAST UPDATED DATE].

This policy explains what personal data the Thesis app and service (the "Service") use, why, and what you can do about it. "We" means [OWNER NAME].

The short version: there is no sign-up. We do not ask for your name, email or phone number. We keep the companies you follow, the holdings and notes you enter and your alert settings so the app works. We show no ads, we do not sell your data, and you can delete everything yourself at any time.

## 1. Who is responsible

[OWNER NAME], [OWNER ADDRESS], [CONTACT EMAIL]. This is the controller of your personal data.

## 2. What we use

### 2.1 Your hidden ID and recovery code

- When you first open the app, it makes a random recovery code of 26 characters. From this code our server works out a hidden ID and a password. We store the ID and a one-way hash of the password. We do not store the code itself.
- The code stays on your phone in encrypted storage. If backup is on, Android also keeps it in Google Block Store, so a new phone can find your data again.
- Anyone who has your code can open your data. We cannot send it to you again.
- We keep technical sign-in records for the ID, such as when it was made and last used, the IP address and the app's technical name.

### 2.2 What you enter in the app

- The companies you follow.
- Holdings, if you choose to enter them: company, and optionally quantity, cost, a label and notes.
- Your notes, the checks you set on companies, your alert rules and your notification settings.
- For "What happened since I bought?", if you use it: the day you bought, and optionally the price, your reason and today's price.
- Feedback you send about a Deep Dive, such as if you would pay for one, and messages you send us with "Report a problem". With such a message we get your app version and Android version, and anything you write in it.
- The Deep Dives you ask for, and how many per day.
- Links you make to share a report. Anyone with such a link can read the report until you delete your data.

### 2.3 Purchases

- Google Play handles payments. We never receive your card number, name or address.
- For each Deep Dive you buy we store the company, the time, Google's order number, whether it was paid or refunded, and a one-way hash of Google's purchase token. If you move a purchase to a new hidden ID with the order number, we store when it was moved.
- Once a day we ask Google Play which payments were refunded.
- To match a payment to you, the app gives Google Play your hidden ID and the company you bought the report for.

[VERIFY: sales are switched off today. Keep this section only if they are on, or planned, when this text is published.]

### 2.4 Notifications

- A random number for this installation, a notification address from Google Firebase Cloud Messaging, the type of device (Android) and when it was last seen.

### 2.5 Technical data

- Your IP address, to pass data to your phone and to limit abuse. Our counters that contain it are deleted after about one day. Our hosting companies also see it in their own short-lived logs.
- A log of actions such as "report requested", with time and hidden ID, kept for 90 days.

### 2.6 What stays on your phone

- Your sign-in keys and settings, in encrypted storage, your guesses about results, and an offline copy of some reports. They are left out of Android's file backup.
- Fingerprint and face unlock is done by Android. We never receive that data.

### 2.7 What we do not use

- No name, phone number, postal address, location, contacts, camera, microphone or access to your broker.
- No advertising ID, no ads and no analytics tools. [VERIFY: PostHog must stay off in the store version. If it is ever turned on, this line changes and consent is needed first.]

### 2.8 Older accounts

Accounts made before 22 December 2026 may still have an email address, a password hash and, for Google sign-in, a Google account number. New accounts of this kind are no longer made. [VERIFY: remove this section once the old accounts are gone.]

## 3. Why we use it, and our legal basis

- To give you the Service you asked for: your list, notes, reports, alerts, purchases and notifications (contract, GDPR Art. 6(1)(b)).
- To keep the Service safe and working: limits against abuse, technical logs, backups (our legitimate interest, Art. 6(1)(f)). You can object.
- To keep records that the law asks for, such as tax records of sales (legal obligation, Art. 6(1)(c)).

You decide whether Android may show notifications, and you can turn them off in the app or in Android at any time.

We make no automated decisions about you. Signals and scores in the app are about companies, not about you.

## 4. Reports and AI

Reports are made by software from public company filings and market data. Your holdings, notes and feedback are not used to write them. If a text is written by an AI model, the model receives public information about the company, not your data.

One text is made for you alone: the short story in "What happened since I bought?". For it, the AI service OpenRouter receives the company's public numbers from around the time you bought and from today, and how far the share price moved in between. It does not receive your ID, the exact day, the price you typed or your reason. [VERIFY: Deep Dive texts by AI are off today. Before turning them on, say so here.]

## 5. Who receives data

These companies work for us or are needed to run the Service:

- Supabase: database, files and sign-in, in Frankfurt, Germany (EU).
- Cloudflare: passes the app's requests to our server.
- Google: Firebase Cloud Messaging for notifications, Google Play for the app and payments, and Block Store for the recovery code if your phone's backup is on.
- GitHub: runs our daily jobs, which prepare reports and notifications and make an encrypted backup of the database.
- OpenRouter: AI texts, only with the information named in section 4.

[VERIFY: data processing agreements accepted with each of them.]

We do not sell your data and we do not share it for advertising. We may give data to an authority if the law requires it.

Sources of public data, such as the US Securities and Exchange Commission, do not receive your personal data from us.

## 6. Transfers outside the EU

Cloudflare, Google, GitHub, OpenRouter and Supabase are US companies or have US parent companies, so some data may be handled outside the European Economic Area. We rely on the EU-US Data Privacy Framework where the company is certified, and otherwise on the European Commission's Standard Contractual Clauses. [VERIFY: per provider.]

## 7. How long we keep it

- Your data: until you delete it. [VERIFY: decide whether IDs that have not been used for a long time are deleted automatically.]
- Log of actions: 90 days.
- Counters with IP addresses: about one day.
- Encrypted backups: made every day, the newest 14 are kept, so deleted data leaves the last backup after about two weeks.
- Records of sales that the law makes us keep: for as long as the law says. [VERIFY: which records and how long.]

## 8. Delete your data

- In the app: Settings > Your data > Delete my data.
- Without the app: open /auth/delete-account on this website and enter your recovery code.

This deletes your hidden ID, list, holdings, notes, checks, alerts, settings, notification address, share links and our record of your purchases. Reports about companies can stay, because they are not about you. The log keeps the random number of the deleted ID for up to 90 days as proof of the deletion.

Removing the app from your phone does not delete the data on our server.

## 9. Your rights

You can ask for a copy of your data, have it corrected or deleted, have its use limited, receive it in a common format, and object to use based on our legitimate interest. Write to [CONTACT EMAIL]. We answer within one month.

We do not know who you are, so we can only find your data with your recovery code or your hidden ID. We will tell you a safe way to prove that the data is yours. Do not put the code in a normal email.

You can also complain to a data protection authority, for example in the country where you live. In Romania this is the ANSPDCP (www.dataprotection.ro).

If you live in the UK, Switzerland or a US state with its own privacy law, you have similar rights under that law and can use them in the same way. [VERIFY: add local sections, and a UK representative if needed, before opening the app in those countries.]

## 10. Security

Connections are encrypted (HTTPS), secrets are stored only as one-way hashes, the database is closed to the public and backups are encrypted. No system is perfectly safe. If a breach puts you at risk, we will tell you and the authorities as the law requires.

## 11. Children

Thesis is for people aged 18 and over. If you think a child has used it, write to [CONTACT EMAIL] and we will help to delete the data.

## 12. Changes

We post changes here and update the date above. If a change matters, we also tell you in the app before it takes effect.
`;

const termsMarkdown = `
# Thesis Terms of Service

**${LEGAL_DRAFT_BANNER}**

Effective date: [EFFECTIVE DATE]. Last updated: [LAST UPDATED DATE].

These terms are a contract between you and [OWNER NAME] ("we", "us") for the Thesis app and service (the "Service"). By using the Service you agree to them. If you do not agree, do not use it. The Privacy Policy explains how we handle your data.

## 1. Who can use Thesis

You must be at least 18 years old. The Service is offered in [ELIGIBLE COUNTRIES].

## 2. What Thesis is

Thesis is a research tool. It collects public company filings, market data and economic data, and uses software to turn them into summaries, reports, alerts and signals about companies and markets.

## 3. Not financial advice

**Thesis is a research tool, not financial advice.** Read this section carefully.

- Everything in the Service is general information. It is not investment, financial, legal or tax advice, and not an offer to buy or sell anything.
- **Signals, scores and labels are not recommendations.** A label such as "Positive" or a score such as "72" is an automatic summary of public information about a company at one moment. It does not tell you to buy, sell or hold, and it does not know your situation, goals or needs.
- We are not an investment firm, broker or investment adviser. [VERIFY: counsel to confirm the status and wording for each launch country.]
- Content can be wrong, incomplete or late. Expected dates are estimates. Always check important facts in the original filing.
- Past results do not predict future results. Investments can lose value, up to all the money you put in.
- You alone decide what you do with your money. If you need advice, ask a licensed professional.

## 4. Your recovery code

- There is no account to sign up for. Your data belongs to a hidden ID, and your recovery code is the only key to it.
- Write the code down and keep it private. Anyone who has it can read, change and delete your data.
- If you lose both your phone and the code, we cannot bring your data back. A Deep Dive you bought is the exception, see section 5.

## 5. Price and purchases

- The app is free. Some reports, called Deep Dives, may cost money. The price, with tax, is shown before you buy. [VERIFY: sales are switched off today.]
- A purchase is one payment for one Deep Dive about one company. It is not a subscription and nothing renews.
- You can open a Deep Dive you bought again at no extra cost while the Service exists and you keep your data. A new Deep Dive made after the company reports new results is a new purchase.
- If you lose your code, Google's order number (on the receipt, it starts with GPA) moves a Deep Dive you bought to your new hidden ID, up to 3 times in 12 months. It is then gone from the old ID. Keep the number private: anyone who has it can do this.
- If a Deep Dive you paid for cannot be made, you can make one for the same company again without paying again. Your legal right to your money back stays as it is.
- Google Play takes the payment, and its terms apply to it. Ask Google Play for a refund first, or write to us at [CONTACT EMAIL]. After a refund you can no longer open that Deep Dive in the app.
- Deleting your data also removes the Deep Dives you bought. The order number cannot bring them back after that.

## 6. Right to withdraw (EU and UK consumers)

You normally have 14 days to withdraw from an online purchase without giving a reason. A Deep Dive is digital content that is delivered at once. If you ask for that and confirm that you lose the right to withdraw, the right ends when delivery starts. [VERIFY: counsel to confirm this wording, and the confirmation step that the app or Google Play must show before the purchase.]

## 7. What is not allowed

You must not:

- resell, publish or pass on reports or data from the Service for commercial purposes;
- copy the Service with automated tools, or get around its limits;
- break into, overload or disturb the Service or other people's data;
- take the app apart to get its source code, except where the law allows it;
- use the Service for market manipulation, insider trading or anything else that is against the law.

## 8. Content

- The Service, its design and its texts belong to us or to those who license them to us. Public filings remain public.
- Some fund prices are based on data provided for free by IEX. Their terms apply to that data: https://www.iex.io/legal/hist-data-terms. [VERIFY: remove if IEX data is switched off for the launch.]
- You may use the Service for your own private research.
- What you enter, such as notes, stays yours. You allow us to store and process it to run the Service for you.

## 9. Changes and ending

- We may change or stop parts of the Service. If a change takes away something you paid for, your legal rights stay in place.
- We may change these terms for a good reason, such as a new law or a new feature. If a change matters, we tell you in the app at least 30 days before. If you do not agree, you can stop using the Service and delete your data.
- You can stop at any time: Settings > Your data > Delete my data.
- We may block use that breaks these terms or the law. Where we can, we tell you first and say why.

## 10. Our responsibility

- We work with care, but we do not promise that the Service is always available or free of errors.
- As far as the law allows, we are not responsible for investment losses, for decisions you make with the Service, or for indirect losses.
- As far as the law allows, our total responsibility is limited to the larger of what you paid us in the last 12 months and [LIABILITY CAP AMOUNT].
- Nothing in these terms limits responsibility for death or injury, fraud, intent, gross negligence, or anything else that the law does not let us limit.
- **If you are a consumer, you keep all rights that the law of your country gives you**, including the rights for digital content that does not work as promised.

## 11. Law and disputes

The law of [GOVERNING LAW, e.g. Romania] applies. If you are a consumer, you also keep the protection of the law of the country where you live, and you can go to court there. Write to us first at [CONTACT EMAIL], because most problems can be solved that way. [VERIFY: links to consumer bodies that the law requires, for example ANPC in Romania.]

## 12. Contact

[OWNER NAME], [OWNER ADDRESS], [CONTACT EMAIL].

Google is not a party to these terms and is not responsible for the Service.
`;

export const LEGAL_DOCUMENTS: Record<LegalDocument["slug"], LegalDocument> = {
  privacy: { slug: "privacy", title: "Thesis Privacy Policy", markdown: privacyMarkdown },
  terms: { slug: "terms", title: "Thesis Terms of Service", markdown: termsMarkdown },
};
