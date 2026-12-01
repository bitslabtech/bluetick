// Ready-made drafts for Superadmin → Landing page → Feature Pages. They are only suggestions:
// nothing is public until the Superadmin adds one, edits it and publishes it.
// Keep every claim to something the product really does; no numbers, quotes or badges.

const h = (title, desc, icon) => ({ title, desc, icon });
const s = (title, body, bullets = []) => ({ title, body, bullets: bullets.join('\n'), image: '' });
const t = (title, desc) => ({ title, desc });
const q = (question, answer) => ({ question, answer });

const page = (p) => ({ status: 'draft', heroImage: '', ctaText: 'Start Free Trial', ...p });

module.exports = [
    page({
        slug: 'whatsapp-business-api', menuLabel: 'WhatsApp Business API', accent: 'emerald', icon: 'MessageCircle',
        eyebrow: 'WhatsApp Business Platform',
        title: 'WhatsApp Business API for growing businesses',
        subtitle: 'The WhatsApp Business API lets a business message customers at scale from one number, with approved templates, automation and a team inbox. OneDash gives you the screens to use it without writing code.',
        highlights: [
            h('One number, whole team', 'Several people reply from the same business number, each with their own login.', 'Users'),
            h('Broadcasts', 'Send approved template messages to the contacts you choose, now or on a schedule.', 'Send'),
            h('Chatbots', 'Build automatic replies by connecting blocks on a canvas.', 'Bot'),
            h('Official Cloud API', 'Messages go through Meta’s WhatsApp Cloud API, not a browser extension or an unofficial tool.', 'ShieldCheck'),
            h('Contacts and tags', 'Keep customers organised so each message reaches the right group.', 'ContactRound'),
            h('Delivery reports', 'See which messages were sent, delivered and read.', 'BarChart3'),
        ],
        sections: [
            s('WhatsApp Business app or Business API?', 'The free WhatsApp Business app suits one person answering chats on a phone. The API is for businesses that need several people, automation or larger campaigns.', [
                'Several team members on one number',
                'Automated replies and multi-step chatbot flows',
                'Template broadcasts to many contacts',
                'Reports on delivery and reads',
            ]),
            s('What you need to start', 'You connect your business to Meta from inside OneDash.', [
                'A Meta (Facebook) business account',
                'A phone number to use for WhatsApp business messaging',
                'Your business details for Meta’s checks',
                'A payment method with Meta for message charges',
            ]),
            s('What it costs', 'There are two separate charges: your OneDash plan for the software, and Meta’s per-message charges, which Meta bills to you. Current plan prices and Meta rates are on the pricing page.'),
        ],
        steps: [
            t('Create your account', 'Sign up and choose a plan.'),
            t('Connect your number', 'Use Meta’s embedded sign-up to link your WhatsApp Business number.'),
            t('Get templates approved', 'Write your message templates and submit them to Meta for review.'),
            t('Start messaging', 'Import contacts, send your first broadcast and reply from the inbox.'),
        ],
        useCases: [
            t('Online and retail stores', 'Share offers, order updates and catalogue links.'),
            t('Clinics, salons and services', 'Send reminders and answer booking questions.'),
            t('Education and coaching', 'Handle enquiries and share class updates.'),
        ],
        faqs: [
            q('Is the WhatsApp Business API free?', 'No. Meta charges for template messages, and software to use the API usually has its own plan fee. See the pricing page for current figures.'),
            q('Can I message anyone I like?', 'No. WhatsApp requires that people have agreed to hear from you, and business-started messages must use approved templates.'),
            q('Do I need a developer?', 'No. You can set up broadcasts, chatbots and the inbox from the OneDash screens.'),
        ],
        ctaTitle: 'Put WhatsApp to work for your business', ctaSubtitle: 'Create an account and connect your number.',
        seoTitle: 'WhatsApp Business API for Business',
        seoDescription: 'What the WhatsApp Business API is, what you need to start, what it costs, and how OneDash lets your team use it for broadcasts, chatbots and support.',
    }),
    page({
        slug: 'whatsapp-broadcast', menuLabel: 'WhatsApp Broadcast', accent: 'indigo', icon: 'Send',
        eyebrow: 'Campaigns',
        title: 'WhatsApp broadcast software for approved campaigns',
        subtitle: 'Send an approved WhatsApp template to a chosen list of customers, right away or at a set time, and see what was delivered and read.',
        highlights: [
            h('Choose your audience', 'Pick contacts, groups or tags, or add numbers by hand.', 'Target'),
            h('Schedule it', 'Send now or set a date and time.', 'CalendarCheck'),
            h('Track results', 'Follow sent, delivered, read and failed messages for each campaign.', 'BarChart3'),
            h('Retarget', 'Send a follow-up to people from an earlier campaign based on what happened to their message.', 'Megaphone'),
            h('Personalise', 'Fill template variables so each person gets their own details.', 'Sparkles'),
            h('Respects opt-outs', 'Contacts marked as opted out are left out of tag-based sends.', 'ShieldCheck'),
        ],
        sections: [
            s('Broadcasting without risking your number', 'Broadcasts go through the official Cloud API. Your number’s quality still depends on how you send.', [
                'Message only people who agreed to hear from you',
                'Use clear, useful templates',
                'Give people an easy way to stop messages',
                'Start with smaller sends and watch the read rate',
            ]),
        ],
        steps: [
            t('Pick a template', 'Choose a template Meta has approved.'),
            t('Choose who gets it', 'Select contacts, groups or tags and fill in the variables.'),
            t('Send or schedule', 'Launch the campaign and watch the report update.'),
        ],
        useCases: [
            t('Offers and launches', 'Tell customers about a sale or a new product.'),
            t('Reminders', 'Payment, appointment and renewal reminders.'),
            t('Updates', 'Share changes in timings, events or deliveries.'),
        ],
        faqs: [
            q('Do broadcasts need approved templates?', 'Yes. Messages your business starts must use a template approved by Meta.'),
            q('Who charges for each message?', 'Meta charges per template message. Your OneDash plan is separate and has its own monthly message limit.'),
            q('Can I send to a purchased list?', 'No. People must have agreed to receive messages from your business, and sending to bought lists can get a number restricted.'),
        ],
        ctaTitle: 'Send your first campaign', ctaSubtitle: 'Import your contacts, choose a template and send.',
        seoTitle: 'WhatsApp Broadcast Software India',
        seoDescription: 'Send approved WhatsApp templates to tagged contacts, schedule campaigns and track delivery and reads with OneDash broadcast software.',
    }),
    page({
        slug: 'whatsapp-chatbot', menuLabel: 'WhatsApp Chatbot', accent: 'violet', icon: 'Bot',
        eyebrow: 'Automation',
        title: 'No-code WhatsApp chatbot builder',
        subtitle: 'Draw your conversation as connected blocks and let WhatsApp answer common questions, collect details and hand over to a person when needed.',
        highlights: [
            h('Drag-and-drop flows', 'Connect message, button, list and media blocks on a canvas.', 'Workflow'),
            h('Collect details', 'Ask for text, numbers and dates, and save them to custom fields.', 'FileText'),
            h('Branch on answers', 'Use conditions and splits to send people down the right path.', 'Target'),
            h('AI replies', 'Add an AI step for questions your fixed flow does not cover.', 'Sparkles'),
            h('Hand over to your team', 'Move a chat to a person when the bot should stop.', 'Users'),
            h('Connect other tools', 'Call a webhook from inside a flow.', 'Globe'),
        ],
        sections: [
            s('More than auto-replies', 'A flow can carry a customer through a whole task.', [
                'Show products or options as buttons and lists',
                'Share a location or a file',
                'Add a payment step',
                'Wait, then follow up',
                'Notify your team',
            ]),
        ],
        steps: [
            t('Choose a trigger', 'Decide which message starts the flow.'),
            t('Build the path', 'Add blocks and connect them.'),
            t('Test and switch on', 'Try it from your own phone, then activate it.'),
        ],
        useCases: [
            t('Lead capture', 'Ask the right questions before a salesperson steps in.'),
            t('Bookings', 'Collect a preferred date and details.'),
            t('Support', 'Answer repeat questions at any hour.'),
        ],
        faqs: [
            q('Do I need to code?', 'No. You build flows by placing and connecting blocks.'),
            q('Can a person take over the chat?', 'Yes. A handoff block passes the conversation to your team.'),
            q('Does the AI step cost extra?', 'AI steps use AI tokens. Each plan includes an allowance, shown on the pricing page.'),
        ],
        ctaTitle: 'Build your first flow', ctaSubtitle: 'Start with a simple greeting and grow from there.',
        seoTitle: 'WhatsApp Chatbot Builder (No Code)',
        seoDescription: 'Build WhatsApp chatbot flows without code: buttons, lists, questions, conditions, AI replies and handover to your team.',
    }),
    page({
        slug: 'shared-inbox-crm', menuLabel: 'Shared Inbox & CRM', accent: 'sky', icon: 'Inbox',
        eyebrow: 'Team inbox',
        title: 'WhatsApp shared team inbox and CRM',
        subtitle: 'Let your whole team answer one WhatsApp number, with every chat assigned, labelled and tied to a contact record.',
        highlights: [
            h('Assign chats', 'See what is yours, unassigned or handled by a teammate.', 'Users'),
            h('Control visibility', 'Decide whether members see every chat or only their own.', 'ShieldCheck'),
            h('Quick replies', 'Save common answers and insert them with a shortcut.', 'Zap'),
            h('Labels and tags', 'Mark chats and contacts so you can find and group them.', 'Tag'),
            h('Contact records', 'Keep details and custom fields next to the conversation.', 'ContactRound'),
            h('Works with your bots', 'Chatbot conversations can be handed to a person in the same inbox.', 'Bot'),
        ],
        sections: [
            s('Stop sharing one phone', 'Passing a handset around means missed and double replies. A shared inbox gives each person their own login.', [
                'Everyone replies from the same business number',
                'Ownership of each chat is visible',
                'History stays with the business, not on a staff phone',
            ]),
        ],
        steps: [
            t('Invite your team', 'Add members within your plan’s limit.'),
            t('Set what they can see', 'Choose the visibility and reply rules.'),
            t('Assign and reply', 'Work through new chats and keep contacts up to date.'),
        ],
        useCases: [
            t('Sales teams', 'Follow up leads without losing track.'),
            t('Support desks', 'Share the load during busy hours.'),
            t('Owner-led businesses', 'Hand chats to staff while keeping oversight.'),
        ],
        faqs: [
            q('How many team members can I add?', 'It depends on your plan. The pricing page lists the limit for each one.'),
            q('Can staff reply from the same number?', 'Yes. They reply through OneDash using the business number.'),
            q('Can I reply to a customer at any time?', 'Free-form replies are allowed for 24 hours after the customer’s last message. After that, WhatsApp requires an approved template.'),
        ],
        ctaTitle: 'Bring your team into one inbox', ctaSubtitle: 'Connect your number and invite your colleagues.',
        seoTitle: 'WhatsApp Shared Team Inbox & CRM',
        seoDescription: 'One WhatsApp number for your whole team, with chat assignment, quick replies, labels and contact records in OneDash.',
    }),
    page({
        slug: 'click-to-whatsapp-ads', menuLabel: 'Click-to-WhatsApp Ads', accent: 'rose', icon: 'Megaphone',
        eyebrow: 'Meta ads',
        title: 'Click-to-WhatsApp ads with lead tracking',
        subtitle: 'Run Facebook and Instagram ads that open a WhatsApp chat, and see which ad brought each lead.',
        highlights: [
            h('Connect Meta', 'Link your ad account from inside OneDash.', 'Globe'),
            h('See your leads', 'List the people who messaged after tapping an ad, by ad.', 'Users'),
            h('Follow up', 'Send an approved template to the leads from a particular ad.', 'Send'),
            h('Measure', 'Compare ads by the conversations they start.', 'BarChart3'),
        ],
        sections: [
            s('From ad to conversation', 'Instead of sending people to a form, the ad opens a chat where you can answer at once.', [
                'Fewer steps for the customer',
                'A chatbot can greet and qualify new leads',
                'Your team continues in the shared inbox',
            ]),
        ],
        steps: [
            t('Connect your accounts', 'Link your Meta business and ad account.'),
            t('Create a Click-to-WhatsApp ad', 'Choose your creative, audience and budget.'),
            t('Handle and follow up', 'Reply to new leads and re-contact them with templates.'),
        ],
        useCases: [
            t('Local businesses', 'Reach nearby customers who prefer to chat.'),
            t('High-consideration sales', 'Answer questions before someone decides.'),
            t('Event and course sign-ups', 'Collect interest and send details.'),
        ],
        faqs: [
            q('Who bills the ad spend?', 'Meta bills ad spend to your ad account. It is separate from your OneDash plan.'),
            q('Which plans include this?', 'Meta Ads features depend on your plan. The comparison table on the pricing page shows which include them.'),
        ],
        ctaTitle: 'Turn ad clicks into chats', ctaSubtitle: 'Connect your ad account and start tracking leads.',
        seoTitle: 'Click-to-WhatsApp Ads & Lead Tracking',
        seoDescription: 'Run Click-to-WhatsApp ads on Facebook and Instagram, see which ad brought each lead and follow up from OneDash.',
    }),
    page({
        slug: 'online-store', menuLabel: 'Online Store', accent: 'amber', icon: 'ShoppingBag',
        eyebrow: 'Sell online',
        title: 'Online store with WhatsApp checkout',
        subtitle: 'Create your own web store, share the link anywhere, and take orders on WhatsApp or through a payment gateway.',
        highlights: [
            h('Your own storefront', 'Products, categories and themes under your brand.', 'ShoppingBag'),
            h('Two ways to check out', 'Send the order to WhatsApp, or take payment through a gateway such as Razorpay or PhonePe.', 'CreditCard'),
            h('Coupons', 'Create discount codes for your customers.', 'Tag'),
            h('Orders and stock', 'Manage orders and inventory in one place, with a point-of-sale screen for counter sales.', 'FileText'),
            h('Custom domain', 'Use your own web address.', 'Globe'),
            h('Shoppable videos', 'Show products through short videos on the store.', 'Sparkles'),
        ],
        sections: [
            s('Running the store', 'The tools you need after the first order are included.', [
                'Bulk product import',
                'Shipping labels',
                'Abandoned cart list',
                'Tax settings including GST',
                'Search settings for your store pages',
            ]),
        ],
        steps: [
            t('Name your store', 'Add your logo, details and checkout choice.'),
            t('Add products', 'Enter them one by one or import them.'),
            t('Share the link', 'Put it in chats, ads, social profiles and QR codes.'),
        ],
        useCases: [
            t('Home businesses', 'Take orders without building a website.'),
            t('Retail shops', 'Offer your catalogue online alongside the counter.'),
            t('Food and speciality sellers', 'Show products and collect orders directly.'),
        ],
        faqs: [
            q('How do customers pay?', 'They can send the order to you on WhatsApp, or pay through a connected payment gateway. Gateways charge their own processing fees.'),
            q('Do I need hosting?', 'No. The store is hosted for you.'),
            q('Can I use my own domain?', 'Yes, you can connect a custom domain if your plan includes a store.'),
        ],
        ctaTitle: 'Open your store', ctaSubtitle: 'Add a few products and share the link today.',
        seoTitle: 'Online Store Builder with WhatsApp Checkout',
        seoDescription: 'Build your own online store with WhatsApp or gateway checkout, coupons, stock, orders and a custom domain.',
    }),
    page({
        slug: 'digital-business-card', menuLabel: 'Digital Business Card', accent: 'indigo', icon: 'QrCode',
        eyebrow: 'vCards & NFC',
        title: 'Digital business card with QR and NFC',
        subtitle: 'Share your contact details, links and WhatsApp button from one mobile page, by link, QR code or a tap of an NFC card.',
        highlights: [
            h('Designed layouts', 'Pick a theme and set your colours.', 'Sparkles'),
            h('QR code', 'Let people scan to open your card.', 'QrCode'),
            h('NFC cards', 'Tap a physical card on a phone to open your profile.', 'Smartphone'),
            h('Enquiries', 'Collect messages from people who view your card.', 'MessageCircle'),
            h('View reports', 'See how often your card is opened.', 'BarChart3'),
        ],
        sections: [
            s('One card that stays current', 'Change your number or offer once and everyone who opens the card sees the new details.', [
                'No reprinting for small changes',
                'Links to your store, social profiles and website',
                'Visitors need no app',
            ]),
        ],
        steps: [
            t('Create your card', 'Add your details, photo and links.'),
            t('Pick a design', 'Choose a theme that suits your brand.'),
            t('Share it', 'Send the link, show the QR code or tap an NFC card.'),
        ],
        useCases: [
            t('Consultants and freelancers', 'Show your work and let people contact you.'),
            t('Sales staff', 'Share details at meetings and exhibitions.'),
            t('Shops', 'Put the QR code on your counter or packaging.'),
        ],
        faqs: [
            q('Do people need an app to see my card?', 'No. It opens in the phone’s web browser.'),
            q('Does every phone support NFC?', 'Most recent smartphones do. The QR code and link work as a fallback.'),
        ],
        ctaTitle: 'Make your digital card', ctaSubtitle: 'Set it up once and share it everywhere.',
        seoTitle: 'Digital Business Card with NFC & QR',
        seoDescription: 'Create a digital business card with QR code and NFC support, share your links and collect enquiries with OneDash.',
    }),
];
