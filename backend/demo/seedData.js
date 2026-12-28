// The demo world: one shared demo account plus a handful of fictional sample
// accounts, their posts, comments, stories and chats. Everything here is
// invented for this project; none of it describes a real person.
//
// world.js turns these definitions into documents. Times are stored as
// "minutes ago" so every demo login can refresh them and the content always
// looks recent. In text, "@{key}" is replaced with that account's username.

const HOUR = 60;
const DAY = 24 * HOUR;

export const DEMO_ACCOUNT = {
  key: "demo",
  // First free name wins; a real account may already own "demo"
  usernames: ["demo", "demo.account", "demo.sandbox"],
  email: "demo@sastagram.invalid",
  avatar: "/demo/avatar-demo.svg",
  bio:
    "Shared demo account. Look around freely: whatever is posted here stays private and is wiped for the next visitor.",
};

const sample = (name, line) =>
  `${name}. ${line}\nSample account for the SastaGram demo, not a real person.`;

export const PERSONAS = [
  {
    key: "aarav",
    usernames: ["aarav.trails", "aarav.trails.demo"],
    email: "aarav.trails@sastagram.invalid",
    avatar: "/demo/avatar-aarav.svg",
    bio: sample("Aarav", "Weekend trekker, weekday spreadsheet person."),
    lastActiveMinutesAgo: 12,
  },
  {
    key: "meera",
    usernames: ["meera.bakes", "meera.bakes.demo"],
    email: "meera.bakes@sastagram.invalid",
    avatar: "/demo/avatar-meera.svg",
    bio: sample("Meera", "Bakes more than one flat can eat."),
    lastActiveMinutesAgo: 3 * HOUR,
  },
  {
    key: "tara",
    usernames: ["tara.brews", "tara.brews.demo"],
    email: "tara.brews@sastagram.invalid",
    avatar: "/demo/avatar-tara.svg",
    bio: sample("Tara", "Coffee, chai and slow mornings."),
    lastActiveMinutesAgo: 4,
  },
  {
    key: "kabir",
    usernames: ["kabir.clicks", "kabir.clicks.demo"],
    email: "kabir.clicks@sastagram.invalid",
    avatar: "/demo/avatar-kabir.svg",
    bio: sample("Kabir", "Photographs whatever holds still long enough."),
    lastActiveMinutesAgo: 9 * HOUR,
  },
  {
    key: "ishaan",
    usernames: ["ishaan.paws", "ishaan.paws.demo"],
    email: "ishaan.paws@sastagram.invalid",
    avatar: "/demo/avatar-ishaan.svg",
    bio: sample("Ishaan", "Lives with a dog who runs the house."),
    lastActiveMinutesAgo: 47,
  },
];

// Who follows whom among the sample accounts. On top of this the demo
// account follows every sample account and every sample account follows it
// back, so its private posts have an audience that no real person can join.
export const PERSONA_FOLLOWS = [
  ["aarav", "tara"],
  ["aarav", "ishaan"],
  ["aarav", "kabir"],
  ["meera", "tara"],
  ["meera", "aarav"],
  ["tara", "aarav"],
  ["tara", "meera"],
  ["tara", "ishaan"],
  ["kabir", "aarav"],
  ["kabir", "meera"],
  ["ishaan", "aarav"],
  ["ishaan", "tara"],
  ["ishaan", "kabir"],
];

// Posts, newest first. `media` is a key in media.js. `likes` are sample
// accounts; `comments` use minutes after the post was published.
export const POSTS = [
  {
    key: "p01",
    author: "tara",
    media: "latte",
    minutesAgo: 25,
    caption: "First cup of the day and the foam actually behaved. #coffee #slowmornings",
    altText:
      "A cup of coffee with latte art on a dark saucer, beside a brass service bell and paper receipts on a wooden counter.",
    likes: ["meera", "aarav", "ishaan"],
    comments: [
      { key: "c01", by: "meera", after: 6, text: "That foam deserves a frame." },
      { key: "c02", by: "aarav", after: 14, text: "Save me a cup for Saturday." },
    ],
  },
  {
    key: "p02",
    author: "aarav",
    media: "waterfall",
    minutesAgo: 1 * HOUR + 50,
    caption:
      "Monsoon turns every trail into a waterfall hunt. Worth the muddy shoes. #trekking #monsoon",
    altText: "A waterfall dropping into a mossy green gorge surrounded by pine forest and mist.",
    likes: ["tara", "ishaan", "kabir", "meera"],
    comments: [
      { key: "c03", by: "tara", after: 9, text: "Muddy shoes are a small price." },
      { key: "c04", by: "ishaan", after: 21, text: "Adding this one to the list." },
      {
        key: "c05",
        by: "aarav",
        after: 34,
        parent: "c04",
        text: "@{ishaan} bring the dog, the trail is an easy one.",
      },
    ],
  },
  {
    key: "p03",
    author: "ishaan",
    media: "walk",
    minutesAgo: 3 * HOUR,
    caption: 'Somebody heard the word "walk". #dogsofsastagram',
    altText: "Close-up of a white and brown terrier tilting its head on a lawn.",
    likes: ["meera", "kabir", "tara"],
    comments: [
      { key: "c06", by: "meera", after: 12, text: "The ears!" },
      { key: "c07", by: "kabir", after: 40, text: "Peak excitement, captured." },
    ],
  },
  {
    key: "p04",
    author: "meera",
    media: "cookies",
    minutesAgo: 5 * HOUR,
    caption: "Two batches of oat cookies this weekend. Help me pick the one to repeat. #baking #homemade",
    altText:
      "Oat cookies in and beside a dark bowl on a slate table, with yellow daffodils and lemon slices.",
    poll: {
      question: "Which batch should I bake again?",
      options: [
        { text: "Classic oat", votes: ["kabir"] },
        { text: "Orange zest", votes: ["aarav", "tara"] },
        { text: "Chocolate chip", votes: ["ishaan"] },
      ],
    },
    likes: ["tara", "aarav", "ishaan", "kabir"],
    comments: [
      { key: "c08", by: "tara", after: 18, text: "Orange zest, obviously.", likes: ["meera"] },
      { key: "c09", by: "ishaan", after: 55, text: "Asking for a friend: are any of them dog friendly?" },
    ],
  },
  {
    key: "p05",
    author: "kabir",
    media: "jellyfish",
    minutesAgo: 8 * HOUR,
    caption: "Went to the aquarium for the air conditioning, stayed for this. #photography",
    altText: "An orange jellyfish drifting through deep blue water.",
    likes: ["aarav", "meera"],
    comments: [{ key: "c10", by: "aarav", after: 25, text: "Looks unreal." }],
  },
  {
    key: "p06",
    author: "aarav",
    media: "camp",
    minutesAgo: 14 * HOUR,
    caption:
      "Camp for the night. Tea tastes better at this height. @{demo} this is the one I keep telling you about. #camping #mountains",
    altText:
      "Yellow tents pitched on snow beside a low stone wall, with snowy peaks behind under a blue sky.",
    likes: ["tara", "kabir", "ishaan"],
    comments: [{ key: "c11", by: "tara", after: 30, text: "Approved. Strongly." }],
  },
  {
    key: "p07",
    author: "tara",
    media: "teapot",
    minutesAgo: 20 * HOUR,
    caption: "Settle this for me. #chai #coffee",
    altText:
      "A glass teapot with a plunger, half full of pale tea, next to a small dark cup with yellow flowers blurred behind.",
    poll: {
      question: "After 4 pm: chai or coffee?",
      options: [
        { text: "Chai", votes: ["aarav", "kabir"] },
        { text: "Coffee", votes: ["ishaan"] },
        { text: "Both, no regrets", votes: ["meera"] },
      ],
    },
    likes: ["meera", "aarav"],
    comments: [{ key: "c12", by: "kabir", after: 45, text: "Chai. This was never a contest." }],
  },
  {
    key: "p08",
    author: "meera",
    media: "breakfast",
    minutesAgo: 1 * DAY + 2 * HOUR,
    caption: "Breakfast that looks like dessert. #breakfast #homemade",
    altText: "A white bowl of oats and yoghurt topped with sliced strawberries.",
    likes: ["tara", "ishaan"],
    comments: [],
  },
  {
    key: "p09",
    author: "ishaan",
    media: "pug",
    minutesAgo: 1 * DAY + 6 * HOUR,
    caption: "Winter mode: on. #dogsofsastagram #cozy",
    altText: "A pug wrapped in a checked blanket sitting on a forest path.",
    likes: ["meera", "tara", "aarav", "kabir"],
    comments: [{ key: "c13", by: "meera", after: 20, text: "Same energy as me in December." }],
  },
  {
    key: "p10",
    author: "kabir",
    media: "petunias",
    minutesAgo: 1 * DAY + 12 * HOUR,
    caption: "Found these growing behind the tea stall. #flowers #photography",
    altText: "Purple petunia flowers with dark centres, photographed close up.",
    likes: ["meera"],
    comments: [],
  },
  {
    key: "p11",
    author: "aarav",
    media: "peaks",
    minutesAgo: 2 * DAY,
    caption: "The view that made the 5 am alarm forgivable. #mountains #trekking",
    altText: "Snow-covered mountain ridges under a deep blue sky with scattered clouds.",
    likes: ["tara", "kabir", "ishaan", "meera"],
    comments: [{ key: "c14", by: "kabir", after: 70, text: "Worth every step." }],
  },
  {
    key: "p12",
    author: "meera",
    media: "strawberries",
    minutesAgo: 2 * DAY + 8 * HOUR,
    caption: "Market haul. Jam plans are forming. #homemade",
    altText: "Ripe strawberries packed in punnets, seen from above.",
    likes: ["tara"],
    comments: [],
  },
  {
    key: "p13",
    author: "tara",
    media: "redTable",
    minutesAgo: 3 * DAY,
    caption: "Red table, strong coffee, no meetings. #coffee",
    altText: "A cup of milky coffee seen from above on a bright red table.",
    likes: ["aarav", "meera", "ishaan"],
    comments: [],
  },
  {
    key: "p14",
    author: "ishaan",
    media: "puppy",
    minutesAgo: 3 * DAY + 10 * HOUR,
    caption: "This face has never done anything wrong, apparently. #dogsofsastagram",
    altText: "A black Labrador puppy lying on wooden boards and looking up.",
    likes: ["tara", "meera", "kabir"],
    comments: [{ key: "c15", by: "tara", after: 15, text: "Innocent until proven otherwise." }],
  },
  {
    key: "p15",
    author: "kabir",
    media: "lane",
    minutesAgo: 4 * DAY,
    caption: "Quiet lane, loud bricks. #streetphotography #photography",
    altText: "A narrow paved lane between red brick buildings leading towards taller buildings.",
    likes: ["aarav"],
    comments: [],
  },
  {
    key: "p16",
    author: "aarav",
    media: "valley",
    minutesAgo: 4 * DAY + 16 * HOUR,
    caption: "Sat here for an hour and did nothing. Highly recommended. #trekking",
    altText: "View from a rocky cliff down to a blue river winding between steep mountains.",
    likes: ["tara", "ishaan"],
    comments: [],
  },
  {
    key: "p17",
    author: "meera",
    media: "onions",
    minutesAgo: 5 * DAY + 12 * HOUR,
    caption: "Sunday prep. The onions won. #homemade #cooking",
    altText: "Halved red onions, peppercorns, parsley and root vegetables on a wooden chopping board.",
    likes: ["kabir", "tara"],
    comments: [],
  },
  {
    key: "p18",
    author: "tara",
    media: "pourOver",
    minutesAgo: 6 * DAY,
    caption: "Learning pour-over the slow way. #coffee #slowmornings",
    altText: "Hot water being poured from a kettle into a pour-over coffee dripper on a glass carafe.",
    likes: ["meera"],
    comments: [],
  },
  // The demo account's own two posts. The account is private, so only the
  // sample accounts (its followers) and the visitor ever see these.
  {
    key: "d01",
    author: "demo",
    media: "forest",
    minutesAgo: 9 * HOUR,
    caption: "Sunday view. #weekend",
    altText: "Dark pine forest in the foreground with a turquoise sea and distant hills behind.",
    likes: ["kabir", "tara"],
    comments: [{ key: "c16", by: "kabir", after: 6 * HOUR, text: "Nice light!" }],
  },
  {
    key: "d02",
    author: "demo",
    media: "sea",
    minutesAgo: 2 * DAY + 3 * HOUR,
    caption: "Testing the waters. Literally. #firstpost",
    altText: "Calm blue sea with driftwood and dark rocks in the foreground and low hills on the horizon.",
    likes: ["aarav", "meera", "tara"],
    comments: [
      { key: "c17", by: "aarav", after: 5 * HOUR, text: "Looks peaceful. Where is this?" },
      { key: "c18", by: "ishaan", after: 7 * HOUR, text: "Bring the dog next time." },
    ],
  },
];

// Stories shown in the visitor's story bar (all inside the 24 hour window).
export const STORIES = [
  { by: "tara", media: "storySteam", minutesAgo: 2 * HOUR, seenBy: ["meera", "aarav"] },
  { by: "tara", media: "storyCup", minutesAgo: 1 * HOUR + 20, seenBy: ["meera"] },
  { by: "aarav", media: "storyFalls", minutesAgo: 4 * HOUR, seenBy: ["tara", "ishaan", "kabir"] },
  { by: "ishaan", media: "storyPug", minutesAgo: 6 * HOUR, seenBy: ["tara"] },
  { by: "meera", media: "storyBerries", minutesAgo: 9 * HOUR, seenBy: ["tara", "aarav"] },
];

// What the demo account has already done when a visitor arrives.
export const DEMO_LIKES = ["p02", "p09", "p13"];
export const DEMO_BOOKMARKS = ["p11", "p08"];

// Notifications waiting for the visitor, newest first.
export const NOTIFICATIONS = [
  { from: "tara", type: "like", post: "d01", text: "liked your post", minutesAgo: 40, read: false },
  { from: "kabir", type: "comment", post: "d01", text: "Nice light!", minutesAgo: 3 * HOUR, read: false },
  { from: "aarav", type: "mention", post: "p06", text: "mentioned you", minutesAgo: 14 * HOUR, read: false },
  { from: "ishaan", type: "follow", text: "started following you", minutesAgo: 1 * DAY, read: true },
  { from: "meera", type: "like", post: "d02", text: "liked your post", minutesAgo: 1 * DAY + 20 * HOUR, read: true },
  {
    from: "aarav",
    type: "comment",
    post: "d02",
    text: "Looks peaceful. Where is this?",
    minutesAgo: 1 * DAY + 22 * HOUR,
    read: true,
  },
];

// Direct messages. `from` is "demo" or the sample account the thread is with.
export const DIRECT_CHATS = [
  {
    with: "meera",
    messages: [
      { from: "meera", minutesAgo: 4 * HOUR + 30, text: "Saved you two cookies from the orange zest batch." },
      { from: "demo", minutesAgo: 4 * HOUR + 12, text: "You are the best. That one gets my vote in your poll." },
    ],
  },
  {
    with: "tara",
    messages: [
      { from: "tara", minutesAgo: 1 * DAY + 2 * HOUR, text: "Hey! Are you joining the trek on Saturday?" },
      { from: "demo", minutesAgo: 1 * DAY + 1 * HOUR, text: "Thinking about it. How early is early?" },
      { from: "tara", minutesAgo: 1 * DAY + 55, text: "Aarav says 6 am. I say bring a flask." },
      { from: "demo", minutesAgo: 1 * DAY + 40, text: "Deal. I will bring the snacks." },
      { from: "tara", minutesAgo: 1 * HOUR + 40, text: "This is the trail, by the way.", post: "p02" },
      { from: "demo", minutesAgo: 1 * HOUR + 30, text: "That waterfall! I am in.", reaction: "\u2764\uFE0F" },
      { from: "tara", minutesAgo: 35, text: "Perfect. See you on Saturday.", unread: true },
    ],
  },
];

// One group chat. The demo account has read everything up to `readMinutesAgo`.
export const GROUP_CHAT = {
  key: "trek",
  name: "Saturday trek",
  admin: "aarav",
  members: ["aarav", "tara", "ishaan"],
  readMinutesAgo: 2 * HOUR,
  messages: [
    { from: "aarav", minutesAgo: 5 * HOUR, text: "Plan for Saturday: we start at 6 am and are back by lunch." },
    { from: "ishaan", minutesAgo: 4 * HOUR + 50, text: "Can the dog come?" },
    { from: "aarav", minutesAgo: 4 * HOUR + 45, text: "The dog is better prepared than you are." },
    { from: "tara", minutesAgo: 4 * HOUR + 20, text: "I am carrying the flask. Nobody touches it before the top." },
    { from: "demo", minutesAgo: 3 * HOUR, text: "Count me in. What should I bring?" },
    { from: "aarav", minutesAgo: 55, text: "Water, a cap and a good mood." },
    { from: "ishaan", minutesAgo: 50, text: "And treats. For the dog. Mostly." },
  ],
};
