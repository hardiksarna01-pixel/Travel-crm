import type { FollowText, Plan } from './followup'
import type { EmailTemplate } from './email'
import type { FeedbackForm } from './feedback'
import type { PayMethod } from './pay'

export type ID = string

export const STAGES = ['new', 'contacted', 'quoted', 'negotiation', 'won', 'lost'] as const
export type Stage = (typeof STAGES)[number]
export const STAGE_LABEL: Record<Stage, string> = {
  new: 'New enquiry', contacted: 'Contacted', quoted: 'Quote sent',
  negotiation: 'Negotiating', won: 'Booked', lost: 'Lost',
}

export const SOURCES = ['Website', 'Google Ads', 'Meta Ads', 'WhatsApp', 'Phone call', 'Walk-in', 'Referral', 'Repeat guest', 'Email', 'Import', 'Other'] as const
export const PRIORITIES = ['hot', 'warm', 'cold'] as const
export type Priority = (typeof PRIORITIES)[number]
export const LOST_REASONS = ['Price too high', 'Booked elsewhere', 'Plan cancelled', 'Not reachable', 'Dates not available', 'Just enquiring', 'Duplicate or spam'] as const
export const PAYMENT_MODES = ['UPI', 'Bank transfer', 'Payment link', 'Card', 'Card EMI', 'Cash', 'Cheque', 'Foreign currency'] as const

export type ThemeKey = 'essential' | 'postcard' | 'signature' | 'maharaja' | 'wilderness'
export const THEMES: { key: ThemeKey; name: string; tier: 'Basic' | 'Premium'; blurb: string }[] = [
  { key: 'essential', name: 'Essential', tier: 'Basic', blurb: 'Compact and price-first. Two or three pages, quick to read on a phone.' },
  { key: 'postcard', name: 'Postcard', tier: 'Basic', blurb: 'Bright and friendly. Made for families, groups and weekend offers.' },
  { key: 'signature', name: 'Signature', tier: 'Premium', blurb: 'Magazine layout with a full cover page. For honeymoons and luxury trips.' },
  { key: 'maharaja', name: 'Maharaja', tier: 'Premium', blurb: 'Jaali borders, arches and gold rules. For Rajasthan, heritage and weddings.' },
  { key: 'wilderness', name: 'Wilderness', tier: 'Premium', blurb: 'A naturalist’s field journal. For Corbett, Ranthambore and trekking trips.' },
]

export interface User {
  id: ID; name: string; email: string; phone: string; role: string
  all_brands: boolean; brand_ids: ID[]; active: boolean; must_change: boolean
  monthly_target: number; last_login: string | null; created_at: string
}
export interface Me extends User { permissions: Permission[] }

export interface Role { key: string; name: string; description: string; permissions: Permission[]; system: boolean }

export interface Brand {
  id: ID; slug: string; name: string; domain: string; tagline: string
  color: string; accent: string; logo_id: ID | null; scene: SceneKey; theme: ThemeKey
  phone: string; whatsapp: string; email: string; address: string; gstin: string
  legal_name: string; review_url: string
  pay_ids: ID[]; pay?: PayMethod[]; quote_prefix: string
  payment_terms: string; cancellation: string; terms: string
  assign_mode: 'round_robin' | 'manual'; assign_user_ids: ID[]
  capture_key: string; active: boolean; created_at: string
}

/** Where a lead really stands, worked out from its stage, quotes and payments. Every lead is in exactly one. */
export const LEAD_STATES = [
  ['new', 'New', 'Nobody has contacted them yet'],
  ['hot', 'Hot', 'Marked hot, negotiating, or opened a quote in the last 3 days'],
  ['warm', 'Warm', 'In touch and still comparing'],
  ['cold', 'Cold', 'Marked cold, or no activity for 14 days'],
  ['about', 'About to pay', 'Accepted a quote or booked, but has not paid anything'],
  ['part', 'Part paid', 'Paid some of the booking. The balance is due'],
  ['paid', 'Paid', 'Paid in full'],
  ['lost', 'Lost', 'Marked lost, or the booking was cancelled'],
] as const
export type LeadState = (typeof LEAD_STATES)[number][0]
export const STATE_LABEL = Object.fromEntries(LEAD_STATES.map(([k, n]) => [k, n])) as Record<LeadState, string>
export interface StateSum { k: LeadState; n: number; /** Quote value, balance due or money received, depending on the state. */ amount: number }
export interface Lead {
  id: ID; ref: number; brand_id: ID; name: string; phone: string; email: string; city: string
  destination: string; travel_date: string | null; service: Kind; nights: number | null; adults: number; children: number
  /** The currency this guest thinks and pays in. The budget is in it. */ currency: string
  budget: number | null; status: Stage; priority: Priority; source: string
  utm_source: string; utm_medium: string; utm_campaign: string; page_url: string
  message: string; owner_id: ID | null; lost_reason: string; /** Always in rupees. */ value: number
  created_at: string; updated_at: string; last_activity_at: string; first_response_at: string | null
  is_sample: boolean; state?: LeadState; /** Balance left on a part paid booking, or what a buyer is about to pay. */ due?: number; next_task_at?: string | null; next_task_title?: string | null; itinerary_count?: number
}

export interface Activity { id: ID; lead_id: ID; user_id: ID | null; type: string; body: string; created_at: string }
export interface Task { id: ID; lead_id: ID | null; owner_id: ID; title: string; type: string; due_at: string; done_at: string | null; lead_name?: string; lead_phone?: string; brand_id?: ID; booking_id?: ID | null; /** Made by an automatic plan. */ plan?: string; step?: string; /** Which message to send. */ msg?: string; lead_status?: Stage }

export type SceneKey = 'dubai' | 'jungle' | 'kerala' | 'rajasthan' | 'himalaya' | 'beach' | 'kashmir' | 'temple' | 'city' | 'alps' | 'taj' | 'voyage'

export interface Day {
  id: ID; title: string; city: string; text: string; activities: string[]
  meals: { b: boolean; l: boolean; d: boolean }; stay: string; transfer: string; media_id: ID | null
  /** Pictures staff chose for an activity, keyed by its text. An empty value means no picture. */
  pics?: Record<string, string>
}
export interface HotelStay { id: ID; city: string; name: string; stars: number; nights: number; room: string; meal: string }
export interface PriceLine { id: ID; label: string; amount: number }
export interface PriceOption { id: ID; name: string; adult: number; child: number; total: number; hotels: HotelStay[]; /** Used when the quote is priced item by item. */ lines?: PriceLine[] }
export interface Flight { id: ID; from: string; to: string; airline: string; number: string; date: string; depart: string; arrive: string; by?: 'flight' | 'train' | 'bus'; cabin?: string; bag?: string; stops?: string }
export interface Cab { id: ID; date: string; time: string; type: string; vehicle: string; from: string; to: string; days: number; note: string }
export interface Sight { id: ID; date: string; time: string; title: string; place: string; hours: string; text: string; /** Picture staff chose. An empty value means no picture. */ pic?: string }
export interface Visa { id: ID; country: string; type: string; entry: string; stay: string; processing: string; docs: string[]; note: string }
/** A file from outside, such as an airline ticket. Its pages are added to the end of the PDF. The id is the stored file. */
export interface DocFile { id: ID; name: string; kind: 'pdf' | 'image'; pages: number }
export interface Departure { id: ID; date: string; seats: number; /** Per adult. 0 means the usual price. */ price: number; /** Counted from bookings by the server. */ booked?: number }
export interface Group { code: string; min: number; leader: string; pickup: string; departures: Departure[]; rates: PriceLine[] }
export type Kind = 'package' | 'flights' | 'hotels' | 'cabs' | 'activities' | 'visa'
export type Part = 'flights' | 'hotels' | 'cabs' | 'sights' | 'visa' | 'price'

export interface ItineraryDoc {
  kind: Kind; tour: 'private' | 'group'; group?: Group
  title: string; subtitle: string; customer: string; destination: string
  scene: SceneKey; cover_media_id: ID | null
  start_date: string; valid_till: string; nights: number; adults: number; children: number
  international: boolean; intro: string; highlights: string[]
  days: Day[]; options: PriceOption[]; flights: Flight[]
  cabs: Cab[]; sights: Sight[]; visas: Visa[]; files: DocFile[]
  /** Order of the parts after the day plan. */ order: Part[]
  inclusions: string[]; exclusions: string[]; notes: string[]
  payment_terms: string; cancellation: string
  /** Real photographs or the built-in illustrations. */
  pictures: 'photo' | 'art'; credits?: Record<string, string>
  /** Every price in the quote is in this currency. */ currency: string; /** Rupees for one unit, fixed on the quote. 1 for rupees. */ rate: number
  price_mode: 'per_person' | 'total' | 'items'; discount: number
  gst_mode: 'extra' | 'included' | 'none'; gst_pct: number; tcs_pct: number
  show: { price: boolean; breakup: boolean; hotels: boolean; flights: boolean; terms: boolean; bank: boolean; dayArt: boolean }
}
export interface CostItem { id: ID; label: string; amount: number }
export interface Costing { items: CostItem[]; markup_pct: number }

export type ItineraryStatus = 'draft' | 'sent' | 'viewed' | 'accepted'
export interface Itinerary {
  id: ID; ref: number; brand_id: ID; lead_id: ID | null; owner_id: ID | null
  title: string; destination: string; status: ItineraryStatus; theme: ThemeKey
  doc: ItineraryDoc; costing?: Costing; /** In the quote's own currency. Times fx gives rupees. */ total: number; currency: string; fx: number; share_token: string | null
  view_count: number; last_viewed_at: string | null; accepted_at: string | null
  is_template: boolean; version: number; created_at: string; updated_at: string
  lead_name?: string; lead_phone?: string
}

export interface ScheduleItem { id: ID; label: string; amount: number; due: string }
export interface Payment { id: ID; booking_id: ID; /** Counted against the booking, in its currency. */ amount: number; /** Rupees that reached us. */ inr: number; mode: string; account: string; reference: string; paid_at: string; note: string; user_id: ID | null }
export interface Traveller { id: ID; name: string; born: string; passport: string; expires: string; note: string; ok: boolean }
export interface Bill { id: ID; vendor: string; item: string; amount: number; due: string; paid_on: string; ref: string }
export interface Booking {
  id: ID; ref: number; lead_id: ID | null; itinerary_id: ID | null; brand_id: ID; owner_id: ID | null
  customer: string; phone: string; email: string; destination: string; start_date: string | null; end_date: string | null
  /** Total, schedule and payments are in this currency. Costs are always in rupees. */ currency: string; /** Rupees for one unit. */ fx: number
  total: number; cost?: number; status: 'confirmed' | 'travelling' | 'completed' | 'cancelled'
  schedule: ScheduleItem[]; /** Names as on ID or passport. */ travellers: Traveller[]; /** What we owe hotels and vendors. Only sent to people who may see costs. */ bills?: Bill[]; notes: string; created_at: string; paid: number; payments?: Payment[]
}

export interface Campaign {
  id: ID; brand_id: ID; name: string; utm_campaign: string; platform: string; spend: number
  start_date: string | null; end_date: string | null; active: boolean
  leads?: number; quoted?: number; won?: number; revenue?: number
  /** From websites on the signed connection: people who asked again, and leads that arrived late. */
  again?: number; late?: number
}

export interface Settings {
  company_name: string; gst_pct: number; tcs_pct: number; quote_valid_days: number
  first_response_mins: number
  legal_name: string; gstin: string; address: string; state: string; sac: string; invoice_note: string
  pay: PayMethod[]; emails?: EmailTemplate[]; texts?: FollowText[]; plans?: Plan[]; forms?: FeedbackForm[]
  /** Rupees we pay vendors for one unit of a foreign currency. */ fx?: Record<string, number>; /** Rupees we count for one unit a guest pays us. */ fx_in?: Record<string, number>; fx_on?: string; /** Added to a vendor's net rate to get a first selling price. */ markup?: number
}
export const DEFAULT_SETTINGS: Settings = {
  company_name: 'TravDeals', gst_pct: 5, tcs_pct: 2, quote_valid_days: 7, first_response_mins: 30,
  legal_name: '', gstin: '', address: '', state: '07', sac: '998555', invoice_note: '', pay: [],
}

/* ---------- permissions ---------- */
export const PERMISSIONS = {
  'leads.view_all': ['Leads', 'See everyone’s leads', 'Without this, a user sees only leads assigned to them.'],
  'leads.edit': ['Leads', 'Add and edit leads', 'Create leads, change stage, log calls and follow-ups.'],
  'leads.assign': ['Leads', 'Assign and reassign leads', 'Hand a lead to another team member.'],
  'leads.import': ['Leads', 'Import leads from files', ''],
  'leads.export': ['Leads', 'Export leads', 'Downloads customer phone numbers and emails.'],
  'leads.delete': ['Leads', 'Delete leads', 'Removes the lead and its history for good.'],
  'itineraries.create': ['Itineraries', 'Create and edit itineraries', ''],
  'itineraries.view_all': ['Itineraries', 'See everyone’s itineraries', ''],
  'costing.view': ['Itineraries', 'See net cost and margin', 'Hidden from everyone else, including on the API.'],
  'templates.manage': ['Itineraries', 'Manage templates and forms', 'Saved itineraries, email templates and feedback forms.'],
  'vendors.view': ['Vendors', 'See vendor packages', 'Net rates also need “See net cost and margin”.'],
  'vendors.edit': ['Vendors', 'Import and edit vendor packages', 'Add vendors, read their messages and files, and set exchange rates.'],
  'bookings.manage': ['Bookings', 'Create and edit bookings', ''],
  'payments.record': ['Bookings', 'Record payments', ''],
  'invoices.manage': ['Bookings', 'Create and cancel invoices', 'Everyone with access to a booking can still download its invoices.'],
  'reports.view': ['Business', 'See company-wide reports', 'Without this, the dashboard shows only a user’s own numbers.'],
  'campaigns.manage': ['Business', 'Manage campaigns and ad spend', ''],
  'admin.users': ['Admin', 'Manage users and roles', ''],
  'admin.brands': ['Admin', 'Manage websites and lead capture', ''],
  'admin.settings': ['Admin', 'Change company settings', ''],
  'admin.audit': ['Admin', 'Read the audit log', ''],
} as const
export type Permission = keyof typeof PERMISSIONS
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[]

export const DEFAULT_ROLES: Role[] = [
  { key: 'admin', name: 'Admin', description: 'Full control. This role cannot be restricted.', system: true, permissions: ALL_PERMISSIONS },
  { key: 'manager', name: 'Manager', description: 'Runs the sales floor. Sees all leads, margins and reports.', system: true,
    permissions: ALL_PERMISSIONS.filter((p) => !p.startsWith('admin.')) },
  { key: 'agent', name: 'Sales agent', description: 'Works on their own leads and quotes. Cannot see margins.', system: true,
    permissions: ['leads.edit', 'itineraries.create', 'vendors.view', 'bookings.manage', 'payments.record'] },
  { key: 'accounts', name: 'Accounts', description: 'Handles bookings and payments across the team.', system: true,
    permissions: ['leads.view_all', 'itineraries.view_all', 'costing.view', 'vendors.view', 'bookings.manage', 'payments.record', 'invoices.manage', 'reports.view'] },
]
