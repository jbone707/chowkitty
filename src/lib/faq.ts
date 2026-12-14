// Questions and answers (James, 2026-12-14: "an extensive FAQ page for users and treasurers once
// they are logged in, and a basic FAQ for the landing page"). Every answer describes what the app
// does today; change the answer in the same commit as the behavior it describes.
// Plain words, short answers, sentence case. Section titles are Title Case.

export type Faq = { q: string; a: string };
export type FaqSection = { title: string; items: Faq[] };

export const SUPPORT_EMAIL = "support@chowkitty.com";

/** Everyone signed in: crew and treasurers. */
export const CREW_FAQ: FaqSection[] = [
  {
    title: "Getting Started",
    items: [
      {
        q: "What is Chowkitty?",
        a: "A meal kitty for one shift at one station. It keeps track of who cooks, who ate and who owes, then points each person to one payment. Chowkitty never holds money.",
      },
      {
        q: "How do I get on my shift?",
        a: "Create an account with your email and a password, or Continue with Google. Then pick your department, station and shift, and type your name the way the crew knows it. If your shift already has a kitty, you're in right away. No invite needed.",
      },
      {
        q: "Who can see my shift's books?",
        a: "Only people on your shift. Every shift at every station has its own books, and nobody on another shift or station can see them, treasurers included.",
      },
      {
        q: "Can I see the kitty balance?",
        a: "Only if your treasurer turns that on. When it's on, you'll find it under More, Kitty.",
      },
      {
        q: "Do I need to download an app?",
        a: "No. Chowkitty runs in your phone's browser. On iPhone, add it to your Home Screen if you want pay reminders (see Paying).",
      },
    ],
  },
  {
    title: "Cooking and Meals",
    items: [
      {
        q: "When is my turn to cook?",
        a: "The Me tab tells you: you're cooking, you're up next, or how many shifts away you are with a rough date. Tap it to see the whole order. Everyone can see the rotation and how many times each person cooked this year.",
      },
      {
        q: "How does the rotation move?",
        a: "One cook for the whole shift. The cook stays on top until every meal of the shift is done, then drops to the bottom. If you're off, the person covering for you isn't asked to cook and you stay on top. The treasurer can pick someone out of order.",
      },
      {
        q: "It's my turn. What do I do?",
        a: "Tap I'm cooking this shift on the Me tab, or wait for the treasurer to confirm you. Once you're confirmed you can add the menu and your receipts, and see how many are eating each meal.",
      },
      {
        q: "How do I add a receipt?",
        a: "On the Me tab, tap Add a receipt. Snap a photo and Chowkitty reads the store, items and total, or just type the total. Check the total before you save. Whoever paid at the store gets paid back for it.",
      },
      {
        q: "I picked something up for the cook. How do I get paid back?",
        a: "Tap Picked something up? Add a receipt on the Me tab. Your receipt is added to the meal and you're paid back for it like the cook is.",
      },
      {
        q: "Is my receipt photo saved?",
        a: "No. The photo is only read to fill in the store, items and total. Chowkitty keeps those details, not the picture.",
      },
      {
        q: "Can I ask the cook for a meal?",
        a: "Yes. Under Past meals on the Me tab, tap the heart on meals you liked, and tap Ask for it to request one this shift. The cook sees your request.",
      },
      {
        q: "How is the cost split?",
        a: "Your treasurer picks one of two ways. Split the receipts: the cost is shared by who actually ate each meal. Set amount: everyone pays a set amount a shift, and the kitty covers the food. If you're there for only part of a shift, you pay for the part you were there.",
      },
      {
        q: "I'm on overtime or a trade. What do I pay?",
        a: "Your share of the meals you're there for, the same day, straight to whoever bought the food (or the kitty, on a set amount). It never goes on anyone else's tab, and covers aren't asked to cook.",
      },
    ],
  },
  {
    title: "Paying",
    items: [
      {
        q: "When can I pay?",
        a: "Once the treasurer confirms the totals. Until then the Me tab shows what you owe so far and who it's waiting on. If you don't pay every shift, what you owe carries over until you do.",
      },
      {
        q: "How do I pay?",
        a: "Tap Pay on the Me tab. Chowkitty works it down to one payment per person. Venmo, Cash App or PayPal opens with the amount and note filled in. Zelle shows who to send it to and a button to copy the amount. Then tap I paid.",
      },
      {
        q: "Does it cost anything?",
        a: "Chowkitty is free and takes no cut. Venmo, Cash App, PayPal and Zelle are free from your bank or balance. Paying with a credit card inside those apps can cost a fee.",
      },
      {
        q: "What happens after I tap I paid?",
        a: "It counts right away. The person you paid gets asked Got it or Didn't get it. If they say they didn't get it, the payment comes off and you owe it again.",
      },
      {
        q: "How do people pay me back?",
        a: "Add your Venmo, Cash App, PayPal or Zelle under More, How You Get Paid and Reminders. When someone pays you, you'll be asked to confirm it came.",
      },
      {
        q: "How do I turn on pay reminders?",
        a: "Go to More, How You Get Paid and Reminders. On Android, use Chrome and turn them on. On iPhone, tap Share in Safari, then Add to Home Screen, open Chowkitty from there and turn them on.",
      },
      {
        q: "I paid, but it says I still owe.",
        a: "Make sure you tapped I paid. If the person you paid said they didn't get it, talk to them or your treasurer and sort it out in person.",
      },
    ],
  },
  {
    title: "Your Account",
    items: [
      {
        q: "I forgot my password.",
        a: "On the sign-in screen, tap Forgot password? and we'll email you a link to set a new one. If you signed up with Google, just tap Continue with Google.",
      },
      {
        q: "How do I change my password?",
        a: "More, Your account, Set or change your password.",
      },
      {
        q: "Can I switch stations or shifts?",
        a: "Yes. More, Your account, Join another station or shift. You can be on more than one shift and switch with Open.",
      },
      {
        q: "How do I leave a shift?",
        a: "More, Your account, then Leave next to the shift. Your past meals stay in that shift's books. A treasurer has to hand the job to someone else first.",
      },
      {
        q: "What do other people see about me?",
        a: "Your shift sees your name, meals and what you owe. When a treasurer adds a cover, people in your department can see your name and home station and shift. Nothing about your money or meals.",
      },
      {
        q: "Does Sign out sign me out everywhere?",
        a: "No. It signs out this phone only, and turns off reminders on it.",
      },
    ],
  },
];

/** Treasurers and co-treasurers only. */
export const TREASURER_FAQ: FaqSection = {
  title: "For Treasurers",
  items: [
    {
      q: "What does the treasurer do?",
      a: "Each shift, Run Shift: take roll call, confirm the cook and close out meals. Then Balance: confirm the totals and mark payments. Settings are set once.",
    },
    {
      q: "How do I start a shift?",
      a: "Run Shift, Start the shift, then Take roll call. Regulars are checked. Uncheck anyone who's off and add overtime or trades by name, with who they're covering for. On a 48, Day 1 and Day 2 have their own tabs.",
    },
    {
      q: "How do I pick the cook?",
      a: "Run Shift, Who's Cooking. Next up is on top; tap a name to pick someone else, or drag to change the order. A first-day person can be added to the rotation. A guest cook doesn't move the rotation.",
    },
    {
      q: "Who can log meals?",
      a: "Only treasurers and co-treasurers. The cook and crew add receipts. You close out each meal: who cooked, who ate and the receipts. Ate out (vendored) is nobody's turn, so the rotation stays put.",
    },
    {
      q: "How do I change the meals for a shift?",
      a: "On Run Shift, add a missing meal for that day, or swipe left on one to delete it (only meals with no receipts, and there's no undo). Tap a meal to change who's eating or add a guest.",
    },
    {
      q: "How do I confirm totals?",
      a: "Balance, This Shift. Check each amount, tap one to change it, then Confirm totals. Nobody can pay until you do. Everyone who owes and has reminders on gets one. Changing an amount afterward means confirming again.",
    },
    {
      q: "Someone paid me in cash. How do I record it?",
      a: "Balance, then Mark paid on their row. Pick where the money went: to a person who's owed, to the kitty, or Split it between them. Undo is right there if you tap the wrong one.",
    },
    {
      q: "How do I find who hasn't paid?",
      a: "Balance, Check payments. It lists who said they paid but it never came, who never said they paid, and who's waiting to be confirmed. Nudge sends a reminder.",
    },
    {
      q: "Where is the kitty's money?",
      a: "Wherever you keep it, like your own Venmo or bank. Chowkitty only keeps the books. When someone pays the kitty, it goes to you.",
    },
    {
      q: "What can I set up?",
      a: "More, Settings: usual meals, 24 or 48 hour shifts, how the crew settles up, split receipts or a set amount, the overtime and trade amount, dues, round up, and whether crew can see the kitty.",
    },
    {
      q: "Can someone help run the books?",
      a: "Yes. Settings, Crew, add a co-treasurer until a last day or with no end date. They get full treasurer powers for your shift. Only you can add or remove them.",
    },
    {
      q: "How do I hand off the treasurer job?",
      a: "Settings, Crew, Make someone else treasurer. They need to have signed in to this shift first.",
    },
    {
      q: "How do I add or remove someone?",
      a: "People can join your shift on their own. You can also add someone in Settings, Crew. Turn off sign-in takes away their access to your shift.",
    },
    {
      q: "How do I fix an old shift?",
      a: "Run Shift, Calendar. Green means done and paid, yellow means someone owes or one thing needs fixing, red means two or more. Tap a shift to see what's left.",
    },
  ],
};

/** The signed-out landing page: the basics a visitor asks before signing up. */
export const LANDING_FAQ: Faq[] = [
  {
    q: "What does it cost?",
    a: "Chowkitty is free. Payments go through Venmo, Cash App, PayPal or Zelle, which are free from a bank or balance.",
  },
  {
    q: "Does Chowkitty hold our money?",
    a: "No. It keeps the books and tells each person who to pay. The money goes straight from person to person.",
  },
  {
    q: "Who can see our books?",
    a: "Only people on your shift. Every shift at every station has its own books and its own treasurer.",
  },
  {
    q: "How do I join my shift?",
    a: "Sign in with Google or an email and password, then pick your department, station and shift. No invite needed. If your shift isn't on Chowkitty yet, you start it and become its treasurer.",
  },
  {
    q: "Do I need to download an app?",
    a: "No. It works in your phone's browser. On iPhone, add it to your Home Screen to get pay reminders.",
  },
  {
    q: "Is it only for Santa Rosa Fire?",
    a: "It's starting with Santa Rosa Fire. Want it for your department? Email us.",
  },
];
