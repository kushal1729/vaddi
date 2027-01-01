import type { Documents } from './index'

export const en: Documents = {
  privacy: {
    title: '{privacyNotice}',
    intro: '{appName} is a private record book for money you lend and money you owe. This page says what it keeps, why, who else handles it, and what you can ask for.',
    parts: [
      ['who', 'Who is responsible', `{operator} runs {appName} and is responsible for your account details.

{address}

Write to {email} about anything on this page.

For the people you record in your book, you decide what to write down and why. We keep those details for you, and use them only to run the app.`],
      ['what', 'What we keep, and why', `- Your account: your name, email address and password, and your phone number if you add it to sign in with. Only a scrambled form of the password is stored, so we cannot read it. We need these to let you in, under our agreement with you.
- Your book: loans, payments, bank loans, photos and PDFs you add as proof, the reminders and visits you log, and your business details. We need these to give you what you use the app for, under our agreement with you.
- People in your book: their name, phone number, place, language, photo, your notes, and how they repaid. You choose what to add.
- Questions to the assistant: what you asked and what it answered, so that you can read it again. Only if you allow the assistant.
- Alerts from the website: an address for your browser, so that it can show them. Only if you turn them on. The phone app needs none, because the phone works out its alerts by itself.
- How the app is used: the days you open it, on the website or a phone app, its version and your language, how often you ask the assistant, and how many loans, entries and files you keep. It shows us how many people use the app and what must keep working for them. That is our legitimate interest, and you can object to it.
- What you agreed to, and when: the law expects us to be able to show this.
- Messages you send us: kept so that we can answer them.
- Technical records: the time, internet address and kind of browser of each request, to find faults and stop attacks. This protects you as well as us.

We do not use cookies or anything else to follow you around, here or elsewhere. There are no ads and no trackers from other companies, and we sell nothing about you or anyone in your book.`],
      ['device', 'What stays on your device', 'Your phone or computer keeps a copy of your book, so that it opens without a connection, along with any entries that have not been sent yet. If you set a PIN, a scrambled form of it is kept there, never the PIN itself. If you turn on alerts in the phone app, the phone keeps the ones for the coming weeks: amounts, but no names. Signing out removes all of this. Your language, theme and text size are also kept there.'],
      ['where', 'Where it is kept, and who else handles it', `- The people who run {appName}: they see your name, email address, phone number, how the app is used, and the messages you send them. The app does not show them what is in your book. They open the database itself only to mend a fault, to help you when you ask, or when the law makes them.
- Amazon Web Services: stores everything and sends the sign-in emails. Your data is kept in Mumbai, India.
- AI companies: only if you allow the assistant. The next part says more.
- Google, Apple, Mozilla or Microsoft: deliver the website’s alerts to your browser, if you turn them on. An alert is encrypted on the way and names nobody.
- The messaging app you choose: when you send a reminder or a receipt, we open it with the words filled in. You press send, and that app’s own rules apply.

Amazon Web Services and the AI company we use work for us, under contracts that limit what they may do with your data. We give data to authorities only when the law makes us.

If you live elsewhere, your data travels to India, and to the United States if you use the assistant. Where the law asks for it, our contracts include the standard terms that protect personal data sent abroad.`],
      ['ai', 'The assistant and AI companies', `The assistant is an AI. Nothing goes to an AI company until you allow it in the app, and you can take that back at any time under {settings} > {assistantAndApps}.

When you ask something, your question and the figures needed to answer it go to Groq in the United States, or to the company whose key you added: Anthropic, OpenAI, Google or Groq. The names of people, banks and places in your book are replaced with codes before a question is sent. A name you spell in an unusual way may still go as you typed it. Phone numbers, photos, notes and proofs are never sent.

If you speak instead of typing, the recording is sent as it is, so any name you say is heard. It is not kept once it has been turned into text.

We have told Groq to keep nothing. If you add your own key, that company’s terms apply.

You can also connect Claude or ChatGPT to your book. It can then read names, amounts and dates for 30 days or until you disconnect it. It cannot change anything, and it never sees phone numbers, places, notes, photos or proofs.

Your book is not used to train AI.`],
      ['score', '{score}', 'The app can show a score for how well someone has repaid you. It is a fixed formula applied to your own records, not AI. It is not a credit bureau score, it is not compared with anyone else’s records, and it is never shared. It decides nothing by itself, and nobody should be refused because of it alone.'],
      ['long', 'How long it is kept', `Your book stays until you delete it. Erasing a person removes their name, phone number, place, photo, notes, proofs and reminders at once. Only amounts and dates stay, so that your own accounts still add up. Deleting your account removes everything at once.

A loan you delete can be brought back for 30 days, and is then erased. The days you opened the app, and how often you asked the assistant, are erased after 400 days.

Backups still hold what was deleted for up to 35 days, and then it is gone from there too. Technical records are kept for 7 days.`],
      ['rights', 'What you can ask for', `Wherever you live, you can:

- See and take your data: {settings} > {yourData} > {downloadAll}.
- Correct it: in the app, at any time. To correct your email address, write to us.
- Delete it: {settings} > {yourData} > {deleteAccount}, or write to us.
- Change your mind: turn the assistant or alerts off in {settings}.
- Object, or ask us to use less: write to us.

We answer within one month and charge nothing. You can also complain to the data protection authority where you live.`],
      ['people', 'If your details are in someone’s book', `Someone who lent you money may have written down your name, phone number, place, photo, notes about you, and what you borrowed and repaid. They got these from you or noted them themselves. They decide what to keep, so ask them first if you want to see, correct or erase it.

You can also write to {email}. Tell us who lent you the money. We pass your request on and help them answer it within one month. We may ask for something that shows it is really you.

We never contact you ourselves, never show your details to other lenders, and never sell them.`],
      ['safe', 'How it is protected', 'Everything is encrypted on its way. The database lets each account read only its own book. AI keys are stored encrypted. You can lock the app on your phone. No system is perfectly safe: if something goes wrong with your data, we tell you and the authorities as the law requires.'],
      ['adults', 'Adults only', '{appName} is for people aged 18 or over. We do not knowingly keep an account for anyone younger. In some places the law makes the phone app ask the App Store or Google Play whether you are an adult. The answer is used only to let you in. It is not kept, and it never reaches us.'],
      ['california', 'If you live in California', 'We collect the kinds of data listed above, for the reasons given there: contact details, financial records, photos, voice recordings, how the app is used, and technical records. We do not sell them or share them for advertising. You can ask to know, correct or delete them as described above, someone else may ask for you with your written permission, and we never treat you differently for asking.'],
      ['changes', 'Changes to this page', 'When something changes that matters to you, the app tells you and asks you to agree again before you go on. The date at the top says when that last happened.'],
    ],
  },
  terms: {
    title: '{termsOfUse}',
    intro: 'These are the rules for using {appName}. They are an agreement between you and {operator}.',
    parts: [
      ['is', 'What {appName} is', `{appName} is a record book. You write down what you lent, what you borrowed and what was paid, and it does the sums.

It is not a bank or a lender. It does not offer, arrange or advertise loans, does not connect borrowers with lenders, and moves no money. Nothing in it is financial, legal or tax advice.`],
      ['who', 'Who can use it', 'You must be 18 or over, and the account must be your own. Keep your password to yourself, and tell us if you think someone else has used your account.'],
      ['law', 'Lending within the law', `The rules about lending money differ from place to place. You are responsible for holding any licence you need, for keeping to limits on interest, and for your taxes.

Collect fairly. You may not use {appName} to threaten, shame or harass anyone, or for anything unlawful. We may close an account that does.`],
      ['people', 'People in your book', `Record other people only when you have a lawful reason, such as a loan between you. Keep no more than you need, keep it correct, and tell them about it where the law asks you to. Answer them when they ask what you hold.

We handle their details for you, and only as you tell us to through the app. We promise that:

- we use their details only to run the app for you
- everyone who works on {appName} must keep them secret
- we protect them as the privacy notice says, and use only the companies named there. Before we add another, we tell you, and you may leave if you object
- we help you answer their requests, and tell you without delay if something goes wrong with their details
- we delete them when you delete your account
- we give you what you need to show that all this is done`],
      ['figures', 'Figures and scores', `Interest, balances, projections and scores are worked out from what you enter. Check them before you act on them. What your bank says you owe is final.

The repayment score only describes how someone has repaid you. Do not refuse anyone because of it alone.`],
      ['assistant', 'The assistant', `The assistant is an AI, and it can be wrong. It cannot change your book: whatever it suggests is saved only when you confirm it. You can report an answer in the app.

If you add your own AI key, you pay that company and its terms apply. Pro is free for now and given on request. If we ever charge for it, nothing is charged until you agree.`],
      ['records', 'Your records', 'Your book belongs to you. Download it from time to time under {settings} > {yourData}, and keep the file somewhere safe.'],
      ['running', 'Keeping it running', 'We work to keep {appName} running and correct, but cannot promise that it never stops or never has a fault. We may change it. If we ever close it, we tell you at least 30 days before, so that you can take your records with you.'],
      ['leaving', 'Leaving', 'You can delete your account at any time. We may suspend or close an account that breaks these rules. Unless the law or someone’s safety prevents it, we tell you first and give you time to download your book.'],
      ['responsible', 'What we are responsible for', `We are responsible for harm we cause on purpose or through serious carelessness, and for everything the law does not let us exclude. Beyond that, we are not responsible for interest, profit or records lost through a fault, a wrong entry, or because no copy was kept.

Nothing here takes away the rights the law gives you as a consumer.`],
      ['changes', 'Changes to these terms', 'When these terms change in a way that matters, the app asks you to agree again. If you do not agree, you can download your book and delete your account.'],
      ['contact', 'Contact', `{operator}

{address}

{email}`],
    ],
  },
  support: {
    title: '{helpPage}',
    intro: 'Answers to common questions, and how to reach us.',
    parts: [
      ['reach', 'How do I reach you?', `Write to {email}. Say what you were doing and what you saw. Never send your password or an AI key.

If you are signed in, you can also use {settings} > {help}.`],
      ['mail', 'The email to confirm my address did not come', 'Look in the spam folder first. Then sign in with the same email and password: the app offers to send the email again. If you typed the address wrongly, create the account again with the right one.'],
      ['phone', 'Can I sign in with my phone number?', 'Yes. Add it under {settings} > {personalInfo}. Then type it on the sign-in page instead of your email, with the same password. We never send anything to it, so you still need your email to set a new password.'],
      ['password', 'I forgot my password', 'On the sign-in page, choose “{forgotPassword}” and type your email address. We send you a link to set a new one.'],
      ['offline', 'Does it work without a connection?', 'Yes. Once you have opened your book on a device, it also opens there without a connection, and you can add loans and payments. They are sent by themselves when the connection is back. Until then they are only on that device, so do not sign out.'],
      ['wrong', 'I made a mistake in an entry', `Open the loan, find the entry and choose “{personChange}”. There you can correct it, or take it out with “{reverse}”. The old one stays in the passbook, crossed out, and no longer counts.

If the amount, the rate or the date of the loan itself is wrong, choose “{editDetails}” on its page. A loan you added by mistake can be deleted at the end of its page. For 30 days you can bring it back.`],
      ['interest', 'How is interest counted?', 'Vaddi is the interest a month on every 100. So 2 vaddi is 2 a month on every 100, or 24% a year. Every month counts as 30 days. Under {settings} > {business} you choose how a month that is not complete is charged.'],
      ['names', 'Two people have the same name', 'That is fine. Every loan has its own number and stands by itself, and two people can share a name. A photo or a place helps you tell them apart.'],
      ['device', 'I have a new phone or computer', 'Sign in there, and your book is on it. On the old one, sign out so that nothing stays behind.'],
      ['delete', 'How do I delete my account?', 'Under {settings} > {yourData} > {deleteAccount}. Everything is erased at once. You can also ask us by email.'],
    ],
  },
  'delete-account': {
    title: '{deletePage}',
    intro: 'You can delete your {appName} account and everything in it, with or without the app.',
    parts: [
      ['app', 'In the app', `1. Sign in.
2. Open {settings} > {yourData}. If you want to keep your records, choose “{downloadAll}” first.
3. Choose “{deleteAccount}”, type your password and confirm.

Everything is erased at once. It cannot be undone.`],
      ['email', 'Without the app', 'Write to {email} from the address you signed up with, and ask us to delete your account. We reply to that address to make sure it is you. The account is deleted within 30 days, and we write back when it is done.'],
      ['erased', 'What is erased', `- your name, email address, phone number and password
- your whole book, with its people, loans, payments, notes, photos and proofs
- questions, answers and your AI key, and the access of any app you connected
- alerts, your settings, and messages you sent us`],
      ['kept', 'What stays for a short time', 'Backups still hold a copy for up to 35 days, and technical records are kept for 7 days. After that nothing is left.'],
      ['part', 'To delete only a part', 'To erase one person, open their page and choose “{eraseTitle}”. To stop using the assistant, turn it off under {settings} > {assistantAndApps}. You do not have to delete your account for either.'],
    ],
  },
}
