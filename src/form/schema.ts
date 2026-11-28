// Single source of truth for the project brief questionnaire.
// The form renderer, validation, the review step and the admin detail view
// are all driven from this file.

export type UploadedFile = {
  path: string
  name: string
  size: number
  type: string
  kind: 'inspiration' | 'brand_asset'
}

export type Value = string | string[] | boolean | UploadedFile[] | Record<string, string> | undefined
export type StepAnswers = Record<string, Value>
export type Answers = Record<string, StepAnswers>

type Ctx = { a: Answers }

export type FieldType =
  | 'text'
  | 'email'
  | 'tel'
  | 'url'
  | 'textarea'
  | 'select'
  | 'radio'
  | 'checkboxes'
  | 'date'
  | 'tags'
  | 'files'
  | 'feature-details'

export type Field = {
  id: string
  label: string
  type: FieldType
  required?: boolean
  help?: string
  placeholder?: string
  options?: string[]
  /** Option that reveals a free-text "other" input for checkboxes/radio. */
  otherOption?: string
  maxLength?: number
  minLength?: number
  autoComplete?: string
  /** Layout hint: span half a row on wide screens. */
  half?: boolean
  showIf?: (ctx: Ctx) => boolean
  fileKind?: UploadedFile['kind']
  accept?: string
}

export type Step = {
  id: string
  title: string
  eyebrow: string
  description: string
  fields: Field[]
}

export const YES_NO = ['Yes', 'No']
export const YES_NO_UNSURE = ['Yes', 'No', 'Not sure']
export const ASSET_OPTIONS = ['Yes, ready', 'Partially', 'No, I need help']

export const CATEGORIES = [
  'Business website',
  'E-commerce website',
  'Portfolio',
  'Personal website',
  'Blog/news platform',
  'Educational platform',
  'Booking/reservation platform',
  'Real estate platform',
  'Restaurant website',
  'Community/nonprofit website',
  'Custom website',
]

export const PAGES = [
  'Homepage',
  'About',
  'Services',
  'Products',
  'Contact',
  'Portfolio',
  'Gallery',
  'Blog',
  'FAQ',
  'Pricing',
  'Testimonials',
  'Team',
  'Other',
]

export const FEATURES = [
  'User registration and login',
  'Admin dashboard',
  'Customer dashboard',
  'Online payments',
  'Mobile Money payments',
  'Shopping cart and checkout',
  'Product management',
  'Booking and appointment scheduling',
  'Contact forms',
  'WhatsApp integration',
  'Live chat',
  'Search and filtering',
  'Newsletter subscriptions',
  'Email notifications',
  'Google Maps integration',
  'Other custom functionality',
]

/** Features complex enough that we ask the client to describe expectations. */
export const ADVANCED_FEATURES = new Set([
  'User registration and login',
  'Admin dashboard',
  'Customer dashboard',
  'Online payments',
  'Mobile Money payments',
  'Shopping cart and checkout',
  'Product management',
  'Booking and appointment scheduling',
  'Live chat',
  'Search and filtering',
  'Newsletter subscriptions',
  'Email notifications',
  'Other custom functionality',
])

export const FEATURE_PROMPTS: Record<string, string> = {
  'User registration and login': 'Who signs up, and what can they do once logged in?',
  'Admin dashboard': 'What do you need to manage — orders, users, content, reports?',
  'Customer dashboard': 'What should customers see — orders, bookings, downloads, profile?',
  'Online payments': 'Card payments? Which provider (Paystack, Stripe, Flutterwave…)? One-off or subscriptions?',
  'Mobile Money payments': 'Which networks (MTN, Telecel, AirtelTigo…)? Any existing merchant account?',
  'Shopping cart and checkout': 'Roughly how many products? Delivery, pickup, discounts, taxes?',
  'Product management': 'Who adds products, and what details does each product need (sizes, variants, stock)?',
  'Booking and appointment scheduling': 'What is booked, by whom, and are deposits or confirmations required?',
  'Live chat': 'Who answers chats, and during which hours?',
  'Search and filtering': 'What will people search, and what filters do they need?',
  'Newsletter subscriptions': 'Do you use a provider already (Mailchimp, Brevo…)?',
  'Email notifications': 'Which events should trigger emails, and to whom?',
  'Other custom functionality': 'Describe the functionality in as much detail as you can.',
}

export const ASSETS = [
  { id: 'logo', label: 'Logo' },
  { id: 'brandColours', label: 'Brand colours' },
  { id: 'businessImages', label: 'Business images' },
  { id: 'productImages', label: 'Product images' },
  { id: 'content', label: 'Written website content' },
  { id: 'videos', label: 'Videos' },
  { id: 'guidelines', label: 'Existing branding guidelines' },
]

const FILE_ACCEPT =
  'image/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.zip,.ai,.eps,.psd,.svg'

export const STATUSES = [
  { value: 'new_submission', label: 'New Submission' },
  { value: 'under_review', label: 'Under Review' },
  { value: 'awaiting_client_response', label: 'Awaiting Client Response' },
  { value: 'quotation_sent', label: 'Quotation Sent' },
  { value: 'approved', label: 'Approved' },
  { value: 'in_development', label: 'In Development' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
] as const

export type Status = (typeof STATUSES)[number]['value']

export const statusLabel = (s: string) => STATUSES.find((x) => x.value === s)?.label ?? s

const str = (v: Value) => (typeof v === 'string' ? v : '')

export const STEPS: Step[] = [
  {
    id: 'client',
    eyebrow: 'Step 1',
    title: 'Client information',
    description: 'Who are we working with? We use these details to contact you about your project.',
    fields: [
      { id: 'fullName', label: 'Full name', type: 'text', required: true, minLength: 2, maxLength: 160, autoComplete: 'name', half: true },
      { id: 'companyName', label: 'Business / company name', type: 'text', required: true, maxLength: 200, autoComplete: 'organization', half: true },
      { id: 'email', label: 'Email address', type: 'email', required: true, autoComplete: 'email', half: true },
      { id: 'phone', label: 'Phone number', type: 'tel', required: true, autoComplete: 'tel', placeholder: '+233 20 000 0000', half: true },
      { id: 'whatsapp', label: 'WhatsApp number', type: 'tel', help: 'Leave blank if it is the same as your phone number.', placeholder: '+233 20 000 0000', half: true },
      { id: 'country', label: 'Country', type: 'text', required: true, autoComplete: 'country-name', half: true },
      { id: 'city', label: 'City / location', type: 'text', autoComplete: 'address-level2', half: true },
      { id: 'industry', label: 'Industry / business category', type: 'text', required: true, placeholder: 'e.g. Hospitality, Fintech, Fashion', half: true },
    ],
  },
  {
    id: 'overview',
    eyebrow: 'Step 2',
    title: 'Website overview',
    description: 'Give us the big picture. Plain language is perfect — there are no wrong answers.',
    fields: [
      { id: 'projectName', label: 'Website / project name', type: 'text', required: true, maxLength: 200 },
      { id: 'about', label: 'What is the website about?', type: 'textarea', required: true, maxLength: 3000 },
      { id: 'business', label: 'Describe your business or organisation', type: 'textarea', required: true, maxLength: 3000 },
      { id: 'purpose', label: 'What is the primary purpose of the website?', type: 'textarea', required: true, maxLength: 2000, placeholder: 'e.g. Generate leads, sell products online, take bookings, build credibility' },
      { id: 'audience', label: 'Who is your target audience?', type: 'textarea', required: true, maxLength: 2000 },
      { id: 'hasWebsite', label: 'Do you currently have an existing website?', type: 'radio', required: true, options: YES_NO },
      { id: 'websiteUrl', label: 'Existing website URL', type: 'url', required: true, placeholder: 'https://', showIf: ({ a }) => a.overview?.hasWebsite === 'Yes' },
    ],
  },
  {
    id: 'category',
    eyebrow: 'Step 3',
    title: 'Website category',
    description: 'Select every category that describes your project.',
    fields: [
      { id: 'categories', label: 'Website type', type: 'checkboxes', required: true, options: CATEGORIES, otherOption: 'Custom website' },
    ],
  },
  {
    id: 'design',
    eyebrow: 'Step 4',
    title: 'Design preferences',
    description: 'Help us understand the look and feel you have in mind.',
    fields: [
      { id: 'appearance', label: 'Describe your ideal website appearance', type: 'textarea', required: true, maxLength: 3000, placeholder: 'Calm and spacious, bold and energetic, warm and friendly…' },
      { id: 'palette', label: 'Preferred colour palette', type: 'text', maxLength: 300, placeholder: 'e.g. Black, white and gold — or “use our brand colours”' },
      { id: 'mode', label: 'Light mode, dark mode or both?', type: 'radio', required: true, options: ['Light mode', 'Dark mode', 'Both', 'No preference'] },
      { id: 'style', label: 'Preferred design style', type: 'checkboxes', required: true, options: ['Minimalist', 'Modern', 'Luxury', 'Corporate', 'Creative', 'Futuristic', 'Other'], otherOption: 'Other' },
      { id: 'references', label: 'Website reference links', type: 'tags', placeholder: 'Paste a link and press Enter', help: 'Websites you like, and what you like about them is a bonus.' },
      { id: 'inspirationFiles', label: 'Screenshots or design inspiration', type: 'files', fileKind: 'inspiration', accept: 'image/*,.pdf', help: 'Images or PDFs, up to 15 MB each.' },
    ],
  },
  {
    id: 'pages',
    eyebrow: 'Step 5',
    title: 'Website pages',
    description: 'Which pages should the website include? You can add your own.',
    fields: [
      { id: 'pages', label: 'Pages', type: 'checkboxes', required: true, options: PAGES },
      { id: 'customPages', label: 'Additional pages', type: 'tags', placeholder: 'Type a page name and press Enter', required: true, showIf: ({ a }) => Array.isArray(a.pages?.pages) && (a.pages.pages as string[]).includes('Other'), help: 'Add each extra page you need.' },
      { id: 'pageNotes', label: 'Anything specific about these pages?', type: 'textarea', maxLength: 2000 },
    ],
  },
  {
    id: 'features',
    eyebrow: 'Step 6',
    title: 'Features & functionality',
    description: 'Select what your website needs to do. For advanced features, tell us what you expect.',
    fields: [
      { id: 'features', label: 'Features', type: 'checkboxes', options: FEATURES },
      { id: 'featureDetails', label: 'Tell us more about these features', type: 'feature-details', required: true, showIf: ({ a }) => Array.isArray(a.features?.features) && (a.features.features as string[]).some((f) => ADVANCED_FEATURES.has(f)) },
    ],
  },
  {
    id: 'assets',
    eyebrow: 'Step 7',
    title: 'Content & brand assets',
    description: 'Let us know what you already have. Missing pieces are fine — we can help create them.',
    fields: [
      ...ASSETS.map<Field>((x) => ({ id: x.id, label: x.label, type: 'radio', required: true, options: ASSET_OPTIONS, half: true })),
      { id: 'assetFiles', label: 'Upload your assets', type: 'files', fileKind: 'brand_asset', accept: FILE_ACCEPT, help: 'Logos, images, documents, brand guidelines. Up to 15 MB per file. Large videos can be shared by link below.' },
      { id: 'assetLinks', label: 'Links to files (Google Drive, Dropbox, WeTransfer…)', type: 'tags', placeholder: 'Paste a link and press Enter' },
    ],
  },
  {
    id: 'technical',
    eyebrow: 'Step 8',
    title: 'Domain & technical',
    description: 'A few practical questions about hosting and services.',
    fields: [
      { id: 'ownsDomain', label: 'Do you own a domain name?', type: 'radio', required: true, options: YES_NO, half: true },
      { id: 'domain', label: 'Your domain name', type: 'text', required: true, placeholder: 'yourbusiness.com', half: true, showIf: ({ a }) => a.technical?.ownsDomain === 'Yes' },
      { id: 'needsDomain', label: 'Do you need domain registration?', type: 'radio', required: true, options: YES_NO_UNSURE, half: true, showIf: ({ a }) => a.technical?.ownsDomain === 'No' },
      { id: 'hasHosting', label: 'Do you have website hosting?', type: 'radio', required: true, options: YES_NO_UNSURE, half: true },
      { id: 'needsHosting', label: 'Do you need hosting?', type: 'radio', required: true, options: YES_NO_UNSURE, half: true, showIf: ({ a }) => a.technical?.hasHosting !== 'Yes' },
      { id: 'needsEmail', label: 'Do you need a professional business email?', type: 'radio', required: true, options: YES_NO_UNSURE, half: true },
      { id: 'needsSeo', label: 'Do you need SEO setup?', type: 'radio', required: true, options: YES_NO_UNSURE, half: true },
      { id: 'needsAnalytics', label: 'Do you need Google Analytics?', type: 'radio', required: true, options: YES_NO_UNSURE, half: true },
      { id: 'needsMaintenance', label: 'Do you need ongoing website maintenance?', type: 'radio', required: true, options: YES_NO_UNSURE, half: true },
    ],
  },
  {
    id: 'timeline',
    eyebrow: 'Step 9',
    title: 'Budget & timeline',
    description: 'This helps us propose the right scope. Estimates are completely fine.',
    fields: [
      { id: 'budget', label: 'Expected project budget', type: 'select', required: true, options: ['Under GH₵ 5,000', 'GH₵ 5,000 – 10,000', 'GH₵ 10,000 – 25,000', 'GH₵ 25,000 – 50,000', 'Above GH₵ 50,000', 'Not sure yet — I need guidance'], half: true },
      { id: 'urgency', label: 'Project urgency', type: 'select', required: true, options: ['Flexible', 'Standard (1–2 months)', 'Soon (within 1 month)', 'Urgent (within 2 weeks)'], half: true },
      { id: 'preferredDate', label: 'Preferred completion date', type: 'date', half: true },
      { id: 'hasLaunchDate', label: 'Is there a specific launch date?', type: 'radio', required: true, options: YES_NO, half: true },
      { id: 'launchDate', label: 'Launch date', type: 'date', required: true, half: true, showIf: ({ a }) => a.timeline?.hasLaunchDate === 'Yes' },
      { id: 'launchReason', label: 'What is driving that date?', type: 'text', maxLength: 300, half: true, showIf: ({ a }) => a.timeline?.hasLaunchDate === 'Yes', placeholder: 'e.g. Product launch, event, campaign' },
      { id: 'additional', label: 'Additional project requirements', type: 'textarea', maxLength: 4000, placeholder: 'Anything else we should know?' },
    ],
  },
]

export const REVIEW_STEP = {
  id: 'review',
  eyebrow: 'Step 10',
  title: 'Final review',
  description: 'Check your answers. Select “Edit” on any section to change it.',
}

export const TOTAL_STEPS = STEPS.length + 1

export const isVisible = (f: Field, a: Answers) => (f.showIf ? f.showIf({ a }) : true)

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const PHONE_RE = /^\+?[0-9 ()\-.]{6,25}$/
const DOMAIN_RE = /^(?!https?:\/\/)([a-z0-9-]+\.)+[a-z]{2,}$/i

export const isUrl = (v: string) => {
  try {
    const u = new URL(v)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

export function validateField(f: Field, v: Value, a: Answers): string | null {
  if (!isVisible(f, a)) return null
  const empty =
    v === undefined ||
    v === '' ||
    (Array.isArray(v) && v.length === 0) ||
    (typeof v === 'string' && v.trim() === '')

  if (f.type === 'feature-details') {
    const selected = ((a.features?.features as string[]) ?? []).filter((x) => ADVANCED_FEATURES.has(x))
    const details = (v as Record<string, string>) ?? {}
    const missing = selected.filter((x) => !details[x]?.trim())
    return missing.length ? `Please describe: ${missing.join(', ')}` : null
  }

  if (empty) return f.required ? requiredMessage(f) : null

  if (typeof v === 'string') {
    const s = v.trim()
    if (f.minLength && s.length < f.minLength) return `Please enter at least ${f.minLength} characters.`
    if (f.maxLength && s.length > f.maxLength) return `Please keep this under ${f.maxLength} characters.`
    if (f.type === 'email' && !EMAIL_RE.test(s)) return 'Please enter a valid email address, e.g. name@company.com.'
    if (f.type === 'tel' && !PHONE_RE.test(s)) return 'Please enter a valid phone number, including country code.'
    if (f.type === 'url' && !isUrl(withProtocol(s))) return 'Please enter a valid web address.'
    if (f.id === 'domain' && !DOMAIN_RE.test(s.replace(/^www\./i, ''))) return 'Please enter a domain like yourbusiness.com.'
    if (f.type === 'date' && Number.isNaN(Date.parse(s))) return 'Please choose a valid date.'
  }

  if (f.otherOption && Array.isArray(v) && (v as string[]).includes(f.otherOption)) {
    const other = str(a[stepOf(f)]?.[`${f.id}Other`])
    if (!other.trim()) return `Please describe your “${f.otherOption}” choice.`
  }
  return null
}

const requiredMessage = (f: Field) => {
  switch (f.type) {
    case 'checkboxes':
      return 'Please select at least one option.'
    case 'radio':
    case 'select':
      return 'Please choose an option.'
    case 'tags':
      return 'Please add at least one item.'
    case 'date':
      return 'Please choose a date.'
    default:
      return 'This field is required.'
  }
}

const stepOf = (f: Field) => STEPS.find((s) => s.fields.includes(f))!.id

export const withProtocol = (s: string) => (/^https?:\/\//i.test(s) ? s : `https://${s}`)

export function validateStep(step: Step, a: Answers): Record<string, string> {
  const errors: Record<string, string> = {}
  for (const f of step.fields) {
    const e = validateField(f, a[step.id]?.[f.id], a)
    if (e) errors[f.id] = e
  }
  return errors
}

/** Strip answers to hidden conditional questions so stale data isn't submitted. */
export function cleanAnswers(a: Answers): Answers {
  const out: Answers = {}
  for (const step of STEPS) {
    const src = a[step.id] ?? {}
    const dst: StepAnswers = {}
    for (const f of step.fields) {
      if (!isVisible(f, a)) continue
      let v = src[f.id]
      if (f.type === 'feature-details') {
        const sel = new Set(((a.features?.features as string[]) ?? []).filter((x) => ADVANCED_FEATURES.has(x)))
        const d = (v as Record<string, string>) ?? {}
        v = Object.fromEntries(Object.entries(d).filter(([k, val]) => sel.has(k) && val?.trim()))
      }
      if (f.type === 'url' && typeof v === 'string' && v.trim()) v = withProtocol(v.trim())
      if (typeof v === 'string') v = v.trim()
      if (v !== undefined) dst[f.id] = v
      if (f.otherOption) {
        const chosen = Array.isArray(v) && (v as string[]).includes(f.otherOption)
        if (chosen) dst[`${f.id}Other`] = str(src[`${f.id}Other`]).trim()
      }
    }
    out[step.id] = dst
  }
  return out
}

export function allFiles(a: Answers): UploadedFile[] {
  return [
    ...((a.design?.inspirationFiles as UploadedFile[]) ?? []),
    ...((a.assets?.assetFiles as UploadedFile[]) ?? []),
  ]
}

/** Human-readable value for review & admin screens. */
export function displayValue(f: Field, stepAnswers: StepAnswers | undefined): string | string[] | null {
  const v = stepAnswers?.[f.id]
  if (v === undefined || v === '' || (Array.isArray(v) && v.length === 0)) return null
  if (f.type === 'files') return (v as UploadedFile[]).map((x) => x.name)
  if (f.type === 'feature-details') {
    const entries = Object.entries((v as Record<string, string>) ?? {}).filter(([, d]) => d)
    return entries.length ? entries.map(([k, d]) => `${k}: ${d}`) : null
  }
  if (Array.isArray(v)) {
    const list = [...(v as string[])]
    const other = f.otherOption && str(stepAnswers?.[`${f.id}Other`])
    if (other) {
      const i = list.indexOf(f.otherOption!)
      if (i >= 0) list[i] = `${f.otherOption}: ${other}`
    }
    return list
  }
  if (f.type === 'date' && typeof v === 'string') return formatDate(v)
  return String(v)
}

export const formatDate = (iso: string) => {
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso)
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}
