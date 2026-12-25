// PA Assignments: which tab a row is in, its order and its amount (PA_ASSIGNMENTS_THREE_TABS_SPEC.md §3, §4, §6).
// The page and both counters use this file. VPK Assistant's data/Tabs.kt follows the same rules: change both together.
import { dayOf, diffDays, parseDay, parseInstant, today as todayDay } from './time';

export type PaTab = 'todo' | 'handover' | 'upcoming';
export type PaKind = 'assignment' | 'sale' | 'invoice';

export interface PaRow {
  key: string;
  kind: PaKind;
  tab: PaTab;
  data: any;
  collected: boolean;   // payment recorded, nothing left to pay, not marked done yet
  amount: number;       // null = not known
  partial: boolean;     // amount is doses only (no invoice yet)
  mode: string;
  since: string;        // handover day, yyyy-MM-dd
  sinceLabel: string;   // Handed over | Assigned | Invoiced | Sold
  waitDays: number;
}

// Accepts 'yyyy-MM-dd' (direct sales) or a full timestamp. A value with a zone is an instant; a bare one is a calendar day.
export function dayKeyOf(d: string): string {
  if (!d) { return ''; }
  return /Z$|[+-]\d\d:?\d\d$/.test(d) && d.length > 10 ? dayOf(d) : parseDay(d);
}

const doses = (a: any): any[] => Array.isArray(a.Schedules) ? a.Schedules : [];
const isFuture = (a: any, today: string): boolean => !!a.TargetDate && dayKeyOf(a.TargetDate) > today;

export function isOpenVisit(a: any): boolean { return !!a.IsScheduledVisit && !a.VisitCompletedAt && !a.IsCompleted; }

export function assignmentTab(a: any, today: string): PaTab {
  if (a.IsCompleted) { return 'handover'; }
  if (isOpenVisit(a)) { return isFuture(a, today) ? 'upcoming' : 'todo'; }
  if (a.AssignmentStatus === 'PendingHandover') { return 'handover'; }
  if (doses(a).some(s => s.IsDone || s.IsPaymentCollected)) { return 'todo'; }
  return isFuture(a, today) ? 'upcoming' : 'todo';
}

function isCollected(a: any, tab: PaTab, paId: number): boolean {
  if (tab !== 'todo' || a.RefusalPending || a.AssignmentStatus === 'PendingHandover') { return false; }
  const list = doses(a);
  if (!list.some(s => s.IsPaymentCollected && s.Amount > 0 && s.PaymentCollectorPaId === paId)) { return false; }
  // Same gates as the buttons: a visit needs every billable dose paid, clinic work this PA's given doses.
  return a.IsScheduledVisit
    ? !list.some(s => s.Amount > 0 && !s.IsPaymentCollected)
    : !list.some(s => s.IsDone && s.Amount > 0 && !s.IsPaymentCollected && s.PaymentCollectorPaId === paId);
}

/** Invoices the PA answers for that no assignment on the list covers. */
export function orphanInvoices(assignments: any[], reconRows: any[]): any[] {
  const covered = new Set(assignments.filter(a => a.InvoiceSubmissionId).map(a => a.InvoiceSubmissionId));
  return (reconRows || []).filter(r => r.RowType === 'Invoice' && r.InvoiceSubmissionId && !covered.has(r.InvoiceSubmissionId));
}

export interface PaSource { assignments: any[]; recon: any[]; pendingSales: any[]; doneSales: any[]; }

export function buildRows(src: PaSource, paId: number, today: string = todayDay()): PaRow[] {
  const recon: { [id: string]: any } = {};
  (src.recon || []).forEach(r => { if (r.RowType === 'Invoice') { recon[r.InvoiceSubmissionId] = r; } });
  const since = (v: string) => ({ since: v, waitDays: v ? Math.max(0, diffDays(today, v)) : 0 });

  const rows: PaRow[] = [];
  src.assignments.forEach(a => {
    const tab = assignmentTab(a, today);
    const inv = a.InvoiceSubmissionId ? recon[a.InvoiceSubmissionId] : null;
    const paid = doses(a).filter(s => s.IsPaymentCollected && s.PaymentCollectorPaId === paId)
      .reduce((t, s) => t + (Number(s.Amount) || 0), 0);
    const invoiced = Number(a.InvoiceAmount) || (inv ? Number(inv.Amount) : 0) || 0;
    const at = a.HandoverDoneAt || (inv && inv.HandoverDoneAt);
    rows.push({
      key: 'a' + a.AssignmentId, kind: 'assignment', tab, data: a, collected: isCollected(a, tab, paId),
      amount: invoiced || paid || null, partial: !invoiced && paid > 0, mode: (inv && inv.PaymentMode) || '',
      ...since(dayKeyOf(at || a.AssignedAt)), sinceLabel: at ? 'Handed over' : 'Assigned',
    });
  });
  const sale = (s: any, tab: PaTab) => rows.push({
    key: 's' + s.SaleBillNo, kind: 'sale', tab, data: s, collected: tab === 'todo' && !!s.IsPaymentCollected,
    amount: Number(s.Amount) || 0, partial: false, mode: s.PaymentMode || '', ...since(dayKeyOf(s.Date)), sinceLabel: 'Sold',
  });
  src.pendingSales.forEach(s => sale(s, 'todo'));
  src.doneSales.forEach(s => sale(s, 'handover'));
  orphanInvoices(src.assignments, src.recon).forEach(r => rows.push({
    key: 'i' + r.InvoiceSubmissionId, kind: 'invoice', tab: r.PendingHandover ? 'handover' : 'todo', data: r, collected: false,
    amount: Number(r.Amount) || 0, partial: false, mode: r.PaymentMode || '',
    ...since(dayKeyOf(r.HandoverDoneAt || r.Date)), sinceLabel: r.HandoverDoneAt ? 'Handed over' : 'Invoiced',
  }));
  return sortRows(rows, today);
}

function todoRank(r: PaRow, today: string): number {
  if (r.collected) { return r.kind === 'assignment' ? 0 : 1; }
  if (r.kind === 'sale') { return 5; }
  if (r.kind === 'invoice') { return 6; }
  const target = r.data.TargetDate ? dayKeyOf(r.data.TargetDate) : '';
  if (target && target < today) { return 2; }
  return r.data.IsScheduledVisit ? 3 : 4;
}

function sortRows(rows: PaRow[], today: string): PaRow[] {
  const tabs: PaTab[] = ['todo', 'handover', 'upcoming'];
  const cmp = (a: any, b: any) => a < b ? -1 : (a > b ? 1 : 0);
  const at = (r: PaRow) => { const d = parseInstant(r.data.AssignedAt || r.data.Date); return d ? d.getTime() : 0; };
  const stop = (r: PaRow) => (r.data.IsScheduledVisit && r.data.StopNumber) || 9999;
  return rows.slice().sort((a, b) => {
    const byTab = tabs.indexOf(a.tab) - tabs.indexOf(b.tab);
    if (byTab) { return byTab; }
    if (a.tab === 'handover') { return cmp(a.since, b.since) || cmp(a.key, b.key); }
    if (a.tab === 'upcoming') {
      return cmp(dayKeyOf(a.data.TargetDate), dayKeyOf(b.data.TargetDate)) || stop(a) - stop(b) || at(b) - at(a);
    }
    const ra = todoRank(a, today);
    return ra - todoRank(b, today) || (ra === 3 ? stop(a) - stop(b) : 0) || at(b) - at(a) || cmp(a.key, b.key);
  });
}

/** Handover total. An invoice shared by two assignments counts once. */
export function handoverTotal(rows: PaRow[]): number {
  const seen = new Set<any>();
  return rows.filter(r => r.tab === 'handover').reduce((t, r) => {
    const id = r.kind === 'assignment' && !r.partial ? r.data.InvoiceSubmissionId : null;
    if (id) { if (seen.has(id)) { return t; } seen.add(id); }
    return t + (r.amount || 0);
  }, 0);
}
