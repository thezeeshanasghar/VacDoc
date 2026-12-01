import { Component } from '@angular/core';
import { AlertController, LoadingController, Platform } from '@ionic/angular';
import { Storage } from '@ionic/storage';
import { PaService } from 'src/app/services/pa.service';
import { ScheduleService } from 'src/app/services/schedule.service';
import { StockService } from 'src/app/services/stock.service';
import { ToastService } from 'src/app/shared/toast.service';
import { environment } from 'src/environments/environment';
import { addDays, dayOf, diffDays, formatDay, parseDay, parseInstant, today as todayDay, weekdayOf } from 'src/app/shared/time';

@Component({
  selector: 'app-assignments',
  templateUrl: './assignments.page.html',
  styleUrls: ['./assignments.page.scss'],
})
export class AssignmentsPage {
  assignments: any[] = [];
  pendingDirectSales: any[] = [];
  completedDirectSales: any[] = [];
  // "Invoice" reconciliation rows with no matching PAAssignment in this response —
  // see orphan-invoice note on loadAll(). Rare, but real money the PA is accountable for.
  orphanInvoiceRows: any[] = [];
  loading: boolean = false;
  paId: number = null;
  dueFilter: 'today' | 'others' = 'today';

  // Cached at loadAll() time — needed on every money-moving call (record-payment-mode,
  // mark-payment-collected) now that those endpoints require caller identity.
  private callerUserId: number = null;
  private securityStamp: string = null;

  // Stat tiles, merged in from the retired Payables page — sourced from
  // GetMyReconciliation.TotalPending, same number that page always showed.
  totalPayable: number = 0;

  constructor(
    private paService: PaService,
    private scheduleService: ScheduleService,
    private stockService: StockService,
    private storage: Storage,
    private toastService: ToastService,
    private alertController: AlertController,
    private loadingController: LoadingController,
    private platform: Platform,
  ) {}

  async ionViewWillEnter() {
    const user = await this.storage.get(environment.USER);
    if (user && user.PAId) {
      this.paId = Number(user.PAId);
      await this.loadAll(this.paId);
    }
  }

  // Single load for the merged page — mirrors the old payables.page.ts's Promise.all
  // pattern. GetMyReconciliation is kept (not dropped) purely to catch "orphan" Invoice
  // rows whose InvoiceSubmissionId has no matching PAAssignment in this PA's own list
  // (e.g. the assignment was later cancelled/deleted, or none existed when the invoice
  // was downloaded — SyncInvoicePaToActiveAssignment's own self-heal comment in
  // ScheduleController documents this as a real, if rare, case) — without this, such an
  // invoice would silently vanish from the PA's view even though she's accountable for it.
  async loadAll(paId: number) {
    this.loading = true;
    const user = await this.storage.get(environment.USER);
    const stamp = await this.storage.get(environment.SECURITY_STAMP);
    const callerUserId = user && user.Id ? Number(user.Id) : undefined;
    this.callerUserId = callerUserId;
    this.securityStamp = stamp;

    try {
      const [assignRes, reconRes, pendingDsRes, completedDsRes] = await Promise.all([
        this.paService.getAssignments(paId, callerUserId, stamp).toPromise(),
        this.paService.getMyReconciliation(paId).toPromise(),
        this.stockService.getPendingDirectSalesForPa(paId).toPromise(),
        this.stockService.getCompletedDirectSalesForPa(paId).toPromise(),
      ]);

      this.assignments = this.sortByUrgency((assignRes && assignRes.IsSuccess) ? (assignRes.ResponseData || []) : []);

      if (reconRes && reconRes.IsSuccess && reconRes.ResponseData) {
        this.totalPayable = reconRes.ResponseData.TotalPending || 0;
        const coveredInvoiceIds = new Set(
          this.assignments.filter(a => a.InvoiceSubmissionId).map(a => a.InvoiceSubmissionId)
        );
        this.orphanInvoiceRows = (reconRes.ResponseData.Rows || []).filter((r: any) =>
          r.RowType === 'Invoice' && r.InvoiceSubmissionId && !coveredInvoiceIds.has(r.InvoiceSubmissionId)
        );
      } else {
        this.totalPayable = 0;
        this.orphanInvoiceRows = [];
      }

      this.pendingDirectSales = (pendingDsRes && pendingDsRes.IsSuccess) ? (pendingDsRes.ResponseData || []) : [];
      this.completedDirectSales = (completedDsRes && completedDsRes.IsSuccess) ? (completedDsRes.ResponseData || []) : [];
    } catch (e) {
      this.toastService.create('Failed to load assignments', 'danger');
    } finally {
      this.loading = false;
    }
  }

  // Step 1: record payment mode, or Step 2: mark done — depending on sale state
  async confirmDirectSaleAction(sale: any) {
    if (!sale.IsPaymentCollected) {
      await this.confirmRecordDirectSalePayment(sale);
    } else {
      await this.confirmMarkDirectSaleDone(sale);
    }
  }

  async confirmRecordDirectSalePayment(sale: any) {
    const alert = await this.alertController.create({
      header: 'Record Payment Mode',
      message: 'Select how the client paid for this sale.',
      inputs: [
        { type: 'radio', label: 'Cash', value: 'Cash', checked: true },
        { type: 'radio', label: 'Online', value: 'Online' },
      ],
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Confirm',
          handler: (selectedMode: string) => {
            this.recordDirectSalePayment(sale, selectedMode || 'Cash');
          }
        }
      ]
    });
    await alert.present();
  }

  private async recordDirectSalePayment(sale: any, mode: string) {
    const loading = await this.loadingController.create({ message: 'Recording payment...' });
    await loading.present();
    this.stockService.recordDirectSalePaymentMode(sale.SaleBillNo, { PaymentMode: mode }).subscribe(
      res => {
        loading.dismiss();
        if (res && res.IsSuccess) {
          sale.IsPaymentCollected = true;
          sale.PaymentMode = mode;
          this.toastService.create('Payment recorded. Tap again to mark as done.');
        } else {
          this.toastService.create((res && res.Message) || 'Failed to record payment', 'danger');
        }
      },
      () => {
        loading.dismiss();
        this.toastService.create('Failed to record payment mode', 'danger');
      }
    );
  }

  async confirmMarkDirectSaleDone(sale: any) {
    const alert = await this.alertController.create({
      header: 'Mark as Done',
      message: `Mark this sale (${sale.PaymentMode}) as handed off to the doctor?`,
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Mark Done',
          handler: () => {
            this.markDirectSaleDone(sale);
          }
        }
      ]
    });
    await alert.present();
  }

  private async markDirectSaleDone(sale: any) {
    const loading = await this.loadingController.create({ message: 'Updating...' });
    await loading.present();
    this.stockService.markDirectSaleDone(sale.SaleBillNo).subscribe(
      res => {
        loading.dismiss();
        if (res && res.IsSuccess) {
          this.pendingDirectSales = this.pendingDirectSales.filter(s => s.SaleBillNo !== sale.SaleBillNo);
          this.toastService.create('Marked as done.');
          if (this.paId) { this.loadAll(this.paId); }
        } else {
          this.toastService.create((res && res.Message) || 'Failed to update', 'danger');
        }
      },
      () => {
        loading.dismiss();
        this.toastService.create('Failed to update', 'danger');
      }
    );
  }

  // Mock's list-caption promises "Sorted by urgency — overdue first, then today, then
  // upcoming" but GetByPA returns rows in raw DB order — sort here using the same
  // urgency() the pill itself renders with, so order and pill never disagree. Within each
  // urgency group, newest-assigned-first (AssignedAt descending) — the most recently
  // handed-off task should surface at the top of its group, not get buried under older
  // ones sorted by target date.
  // pendingHandover/completed-stage cards rank above everything else — they're unconfirmed
  // cash still with the PA (see isPastDueStage's comment), which is more urgent than any
  // TargetDate-based ranking their stale date would otherwise produce.
  private sortByUrgency(list: any[]): any[] {
    // 'none' (no TargetDate) ranks with 'today' — an undated assignment is open work now.
    const rank = { overdue: 1, today: 2, none: 2, upcoming: 3 };
    return [...list].sort((a, b) => {
      const rankA = this.isPastDueStage(a) ? 0 : rank[this.urgency(a)];
      const rankB = this.isPastDueStage(b) ? 0 : rank[this.urgency(b)];
      const rankDiff = rankA - rankB;
      if (rankDiff !== 0) { return rankDiff; }
      // Scheduled visits of the same day follow the route order.
      if (a.IsScheduledVisit && b.IsScheduledVisit && a.StopNumber && b.StopNumber
          && this.dayKeyOf(a.TargetDate) === this.dayKeyOf(b.TargetDate)) { return a.StopNumber - b.StopNumber; }
      const tb = parseInstant(b.AssignedAt); const ta = parseInstant(a.AssignedAt);
      return (tb ? tb.getTime() : 0) - (ta ? ta.getTime() : 0);
    });
  }

  // Matches PaAssignmentTrackingPage's urgency() so overdue/today/upcoming read the same
  // way on both the doctor's tracking view and the PA's own list. Only meaningful for
  // stage() === 'new'/'given'/'invoiced' — pendingHandover/completed cards use their stage
  // pill instead (see due-pill guard in the template).
  urgency(a: any): 'overdue' | 'today' | 'upcoming' | 'none' {
    if (!a.TargetDate) { return 'none'; }
    const targetKey = parseDay(a.TargetDate);
    const todayKey = todayDay();
    if (targetKey < todayKey) { return 'overdue'; }
    if (targetKey === todayKey) { return 'today'; }
    return 'upcoming';
  }

  // Full visit lifecycle for one assignment card: New -> Vaccine Given -> Invoice
  // Downloaded -> Pending Handover (PA marked done, MarkDone endpoint) -> Completed
  // (all paid, Complete endpoint). Row disappears from GetByPA entirely once the doctor
  // confirms cash (IsCashConfirmedByDoctor) — never computed here, that's a filter, not a
  // stage. Order matters: check the latest-reached stage first.
  stage(a: any): 'new' | 'given' | 'invoiced' | 'pendingHandover' | 'completed' {
    if (a.IsCompleted) { return 'completed'; }
    if (a.AssignmentStatus === 'PendingHandover') { return 'pendingHandover'; }
    if (a.HasInvoice) { return 'invoiced'; }
    if (Array.isArray(a.Schedules) && a.Schedules.some((s: any) => s.IsDone)) { return 'given'; }
    return 'new';
  }

  // Cards past "invoiced" stop being about due-dates — their due-pill is replaced by the
  // stage pill (see template). But GetByPA only ever returns a pendingHandover/completed
  // card while IsCashConfirmedByDoctor is still false (the backend filter drops it the
  // instant the doctor confirms) — so every card that reaches this stage is, by
  // definition, money still sitting with the PA that the doctor hasn't taken yet. That's
  // urgent, not "done" — it belongs in Today (never Upcoming, and never date-gated out of
  // Today) until it disappears from the list entirely on cash confirmation. Previously
  // these were excluded from Today/Upcoming and only visible under "All", which buried an
  // unconfirmed handover exactly when it needed to stay visible (real bug, fixed 2026-08-26).
  isPastDueStage(a: any): boolean {
    const s = this.stage(a);
    return s === 'pendingHandover' || s === 'completed';
  }

  // An assignment that's had a dose given/invoiced but still has unpaid schedules needs
  // action right now, regardless of its TargetDate — a PA (or the doctor) still has to
  // record payment mode. Reuses hasUnpaidSchedules' own PaymentCollectorPaId scoping.
  needsPaymentAction(a: any): boolean {
    return this.isPastDueStage(a) ? false : this.hasUnpaidSchedules(a);
  }

  // Two tabs. Today = assigned today (PKT), targeted for today, or overdue.
  // Others = future-dated work and anything else still on the list,
  // anything whose cash handover the doctor hasn't confirmed yet. Confirmed rows are
  // dropped by the API, so nothing lingers once the doctor confirms.
  private todayKey(): string { return todayDay(); }

  // Accepts 'yyyy-MM-dd' (direct sales) or a full timestamp.
  private dayKeyOf(d: string): string {
    if (!d) { return ''; }
    // A value with a zone is an instant (AssignedAt); a bare one is a calendar day.
    return /Z$|[+-]\d\d:?\d\d$/.test(d) && d.length > 10 ? dayOf(d) : parseDay(d);
  }

  // Overdue work stays in Today until it is done or moved: an assignment whose target date
  // has passed and still on the list (not cash-confirmed) is still the PA's job. Only future-dated
  // ones wait in Others.
  private isTodayBucket(a: any): boolean {
    const t = this.todayKey();
    // The PA moved it to a later day (family asked): it waits in Others (spec §4.1).
    if (a.MovedByPa && a.TargetDate && this.dayKeyOf(a.TargetDate) > t) { return false; }
    // Scheduled visits are bucketed by their visit date only: assigning one days ahead must not
    // put it in Today (AssignedAt would). Unpaid cash with the PA still stays visible in Today.
    if (a.IsScheduledVisit) {
      if (!a.TargetDate || this.dayKeyOf(a.TargetDate) === t) { return true; }
      return this.urgency(a) === 'overdue' || this.isPastDueStage(a);
    }
    if (this.dayKeyOf(a.AssignedAt) === t || this.dayKeyOf(a.TargetDate) === t) { return true; }
    return this.urgency(a) === 'overdue';
  }

  // "#3 · 11:00 to 12:00 · G-11/3" for a scheduled visit; empty for at-clinic work.
  visitChip(a: any): string {
    if (!a.IsScheduledVisit) { return ''; }
    const parts: string[] = [];
    if (a.StopNumber) { parts.push('#' + a.StopNumber); }
    if (a.WindowStart) { parts.push(a.WindowStart + ' to ' + this.windowEnd(a)); } else { parts.push('Time TBD'); }
    if (a.Area) { parts.push(a.Area); }
    return parts.join(' · ');
  }

  private windowEnd(a: any): string {
    const p = String(a.WindowStart).split(':');
    const mins = Number(p[0]) * 60 + Number(p[1]) + Number(a.WindowMinutes || 60);
    const h = Math.floor(mins / 60), m = mins % 60;
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }

  // A scheduled visit's doses are usually given at the clinic before the PA leaves, so the dose-based
  // "Vaccine Given" chip would read as finished work. Show the visit status instead (until payment stages).
  stageLabel(a: any): string {
    const st = this.stage(a);
    if (a.IsScheduledVisit && (st === 'new' || st === 'given')) {
      return a.VisitCompletedAt ? '' : 'Visit scheduled';
    }
    return '';
  }

  // v3.2: "Visit completed" is the scheduled visit's one PA action (payment is Mark Done). Shown until tapped;
  // the tap explains what is missing if a billable dose is unpaid. The server re-checks everything.
  canCompleteVisit(a: any): boolean {
    if (!a.IsScheduledVisit || a.VisitCompletedAt || a.RefusalPending) { return false; }
    const sch = Array.isArray(a.Schedules) ? a.Schedules : [];
    if (sch.length === 0) { return false; }
    if (a.TargetDate && this.dayKeyOf(a.TargetDate) > this.todayKey()) { return false; }
    return true;
  }

  async promptCompleteVisit(a: any) {
    const unpaid = (a.Schedules || []).filter((s: any) => s.Amount > 0 && !s.IsPaymentCollected);
    if (unpaid.length > 0) {
      const alert = await this.alertController.create({
        header: 'Payment Pending',
        message: 'Record the payment mode for: ' + unpaid.map((s: any) => s.DoseName).join(', ') + '. Use the money icon on the vaccine page first, then tap Visit completed.',
        buttons: [{ text: 'OK', role: 'cancel' }]
      });
      await alert.present();
      return;
    }
    const confirm = await this.alertController.create({
      header: 'Visit completed',
      message: 'Finish the visit for ' + a.Name + '? The cash moves to Pending Handover for the doctor to confirm.',
      buttons: [{ text: 'Back', role: 'cancel' }, { text: 'Visit completed', handler: () => { this.completeVisit(a); } }]
    });
    await confirm.present();
  }

  completeVisit(a: any) {
    this.paService.completeVisit(a.AssignmentId, this.callerUserId, this.securityStamp).subscribe(
      (res: any) => {
        const ok = res && res.IsSuccess;
        this.toastService.create(ok ? 'Visit completed' : ((res && res.Message) || 'Could not complete the visit'), ok ? 'success' : 'danger');
        if (ok && this.paId) { this.loadAll(this.paId); }
      },
      () => { this.toastService.create('Could not complete the visit', 'danger'); }
    );
  }

  private isTodayExtra(x: any, dateField: string): boolean {
    return this.dayKeyOf(x[dateField]) === this.todayKey();
  }

  get todayDirectSales(): any[] { return this.pendingDirectSales.filter(s => this.isTodayExtra(s, 'Date')); }
  get otherDirectSales(): any[] { return this.pendingDirectSales.filter(s => !this.isTodayExtra(s, 'Date')); }
  get todayCompletedSales(): any[] { return this.completedDirectSales.filter(s => this.isTodayExtra(s, 'Date')); }
  get otherCompletedSales(): any[] { return this.completedDirectSales.filter(s => !this.isTodayExtra(s, 'Date')); }
  get todayOrphans(): any[] { return this.orphanInvoiceRows.filter(r => this.isTodayExtra(r, 'Date')); }
  get otherOrphans(): any[] { return this.orphanInvoiceRows.filter(r => !this.isTodayExtra(r, 'Date')); }

  dueFilterCount(filter: 'today' | 'others'): number {
    if (filter === 'today') {
      return this.assignments.filter(a => this.isTodayBucket(a)).length
        + this.todayDirectSales.length + this.todayCompletedSales.length + this.todayOrphans.length;
    }
    return this.assignments.filter(a => !this.isTodayBucket(a)).length
      + this.otherDirectSales.length + this.otherCompletedSales.length + this.otherOrphans.length;
  }

  get hasAnyRows(): boolean {
    return this.assignments.length + this.pendingDirectSales.length + this.completedDirectSales.length + this.orphanInvoiceRows.length > 0;
  }

  setDueFilter(filter: 'today' | 'others') {
    this.dueFilter = filter;
  }

  // Future-dated scheduled visits wait in Others (spec §53), so a fresh one was invisible on
  // Today. List those assigned in the last 48 h above Today; tapping opens Others.
  get newLaterVisits(): any[] {
    const cutoff = Date.now() - 48 * 3600 * 1000;
    const t = this.todayKey();
    return this.assignments.filter(a => {
      if (!a.IsScheduledVisit || !a.TargetDate || this.dayKeyOf(a.TargetDate) <= t || this.isTodayBucket(a)) { return false; }
      const at = parseInstant(a.AssignedAt);
      return !!at && at.getTime() >= cutoff;
    });
  }

  newVisitDoses(a: any): string {
    const names = (a.Schedules || []).map(function(s: any) { return s.DoseName; }).filter(function(n: any) { return !!n; });
    return names.join(', ');
  }

  newVisitWhen(a: any): string {
    return formatDay(a.TargetDate, 'EEE dd MMM') + (a.WindowStart ? ' · ' + a.WindowStart : '');
  }

  // ── Search + given-date filter ──────────────────────────────────────────────
  // Only rows still on this list (API drops cash-confirmed ones) feed the calendar, so a
  // day is enabled only if a vaccine/sale on it is still awaiting this PA's handover.
  searchText: string = '';
  dateKey: string = '';
  calOpen: boolean = false;
  calYear: number = +todayDay().substring(0, 4);
  calMonth: number = +todayDay().substring(5, 7) - 1;
  readonly weekdayLabels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

  private assignmentGivenKeys(a: any): string[] {
    return (a.Schedules || []).filter((s: any) => s.IsDone && s.Date).map((s: any) => this.dayKeyOf(s.Date));
  }

  get givenDayKeys(): Set<string> {
    const keys = new Set<string>();
    this.assignments.forEach(a => this.assignmentGivenKeys(a).forEach(k => keys.add(k)));
    [].concat(this.pendingDirectSales, this.completedDirectSales, this.orphanInvoiceRows)
      .forEach((r: any) => { if (r.Date) { keys.add(this.dayKeyOf(r.Date)); } });
    return keys;
  }

  private textMatch(...parts: string[]): boolean {
    const q = this.searchText.trim().toLowerCase();
    return !q || parts.some(p => (p || '').toLowerCase().indexOf(q) !== -1);
  }

  private dateMatch(keys: string[]): boolean {
    return !this.dateKey || keys.indexOf(this.dateKey) !== -1;
  }

  private rowMatches(r: any, nameField: string): boolean {
    return this.textMatch(r[nameField]) && this.dateMatch(r.Date ? [this.dayKeyOf(r.Date)] : []);
  }

  get filtersActive(): boolean { return !!this.searchText.trim() || !!this.dateKey; }

  get filteredAssignments(): any[] {
    return this.assignments.filter(a => this.filtersActive || (this.dueFilter === 'today') === this.isTodayBucket(a))
      .filter(a => this.textMatch(a.Name, a.FatherName) && this.dateMatch(this.assignmentGivenKeys(a)));
  }

  // While searching / date-filtering, results span both tabs so an enabled date never
  // lands on an empty list; the tab split applies only when no filter is set.
  private tabRows(today: any[], others: any[]): any[] {
    return this.filtersActive ? today.concat(others) : (this.dueFilter === 'today' ? today : others);
  }

  get visibleDirectSales(): any[] {
    return this.tabRows(this.todayDirectSales, this.otherDirectSales).filter(r => this.rowMatches(r, 'ClientName'));
  }
  get visibleCompletedSales(): any[] {
    return this.tabRows(this.todayCompletedSales, this.otherCompletedSales).filter(r => this.rowMatches(r, 'ClientName'));
  }
  get visibleOrphans(): any[] {
    return this.tabRows(this.todayOrphans, this.otherOrphans).filter(r => this.rowMatches(r, 'PatientName'));
  }

  toggleCal() {
    this.calOpen = !this.calOpen;
    if (this.calOpen) {
      const base = this.dateKey || this.todayKey();
      this.calYear = Number(base.slice(0, 4));
      this.calMonth = Number(base.slice(5, 7)) - 1;
    }
  }

  clearDate(ev?: Event) {
    if (ev) { ev.stopPropagation(); }
    this.dateKey = '';
    this.calOpen = false;
  }

  shiftMonth(delta: number) {
    const m = this.calYear * 12 + this.calMonth + delta;
    this.calYear = Math.floor(m / 12);
    this.calMonth = m % 12;
  }

  get calTitle(): string {
    return formatDay(this.calFirst(), 'MMMM yyyy');
  }

  private calFirst(): string { return this.calYear + '-' + ('0' + (this.calMonth + 1)).slice(-2) + '-01'; }

  // Monday-first grid; null = leading blank cell.
  get calCells(): any[] {
    const keys = this.givenDayKeys;
    const lead = (weekdayOf(this.calFirst()) + 6) % 7;
    const nextFirst = this.calMonth === 11 ? (this.calYear + 1) + '-01-01' : this.calYear + '-' + ('0' + (this.calMonth + 2)).slice(-2) + '-01';
    const days = diffDays(nextFirst, this.calFirst());
    const cells: any[] = [];
    for (let i = 0; i < lead; i++) { cells.push(null); }
    for (let d = 1; d <= days; d++) {
      const key = this.calYear + '-' + ('0' + (this.calMonth + 1)).slice(-2) + '-' + ('0' + d).slice(-2);
      cells.push({ day: d, key: key, enabled: keys.has(key), selected: key === this.dateKey });
    }
    return cells;
  }

  pickDay(c: any) {
    if (!c || !c.enabled) { return; }
    this.dateKey = c.key;
    this.calOpen = false;
  }

  get dateLabel(): string {
    if (!this.dateKey) { return 'Date'; }
    return formatDay(this.dateKey, 'dd MMM');
  }

  formatTargetDate(dateStr: string): string { return formatDay(dateStr, 'dd MMM'); }

  isBulkGroup(a: any): boolean {
    return Array.isArray(a.Schedules) && a.Schedules.filter(function(s: any) { return s.IsDone; }).length >= 2;
  }

  givenCount(a: any): number {
    return (a.Schedules || []).filter(function(s: any) { return s.IsDone; }).length;
  }

  hasUnpaidSchedules(a: any): boolean {
    if (!a.Schedules || !Array.isArray(a.Schedules)) { return false; }
    const paId = this.paId;
    return a.Schedules.some(function(s) { return s.IsDone && !s.IsPaymentCollected && s.Amount > 0 && s.PaymentCollectorPaId === paId; });
  }

  hasInvoiceForAssignment(a: any): boolean {
    return !!a.HasInvoice;
  }

  // whatsAppNumber is already normalized server-side (ToWhatsAppNumber: digits only, no
  // leading 0, country code prefixed once) — opens a blank chat, no prefilled message.
  openParentWhatsApp(whatsAppNumber: string) {
    if (!whatsAppNumber) { return; }
    const url = (this.platform.is('android') || this.platform.is('ios'))
      ? `whatsapp://send?phone=${whatsAppNumber}`
      : `https://web.whatsapp.com/send?phone=${whatsAppNumber}`;
    window.open(url, '_system');
  }

  hasGivenOrPaidSchedules(a: any): boolean {
    if (!a.Schedules || !Array.isArray(a.Schedules)) { return false; }
    // GetByPA's Schedules array is pinned via PAAssignmentSchedule and may include
    // not-yet-given doses (assign-time auto-include) — check IsDone explicitly now.
    return a.Schedules.some(function(s: any) { return s.IsDone; }) || a.Schedules.some(function(s: any) { return s.IsPaymentCollected; });
  }

  getMissingGrowthVaccines(a: any): string[] {
    if (!a.Schedules || !Array.isArray(a.Schedules) || a.ChildType !== 'regular') { return []; }
    return a.Schedules
      .filter(function(s) { return s.IsDone && !s.IsDisease && !s.GrowthNotMeasured && !(s.Weight > 0 || s.Height > 0 || s.Circle > 0); })
      .map(function(s) { return s.DoseName || 'Unknown'; });
  }

  // Mirrors the server gate (ScheduleController.ApplyGrowthGate): regular child, given,
  // non-disease dose with none of weight / height / OFC and no Not measured recorded. (The server also
  // ignores OFC from the 2nd birthday; it is authoritative if this pre-check lets one through.)
  needsGrowthBeforePayment(a: any): boolean {
    if (a.ChildType !== 'regular') { return false; }
    return (a.Schedules || []).some(function(s: any) {
      return s.IsDone && !s.IsDisease && !s.GrowthNotMeasured && !(s.Weight > 0 || s.Height > 0 || s.Circle > 0);
    });
  }

  // "Mark Done" — the earlier of the two completion actions (MarkDone endpoint): gates on
  // at least one paid schedule, moves the assignment to Pending Handover. Available from
  // new/given/invoiced stages. Brought over from the retired payables.page.ts.
  async promptMarkDone(a: any, event?: Event) {
    if (event) { event.stopPropagation(); }
    const unpaid = (a.Schedules || []).filter((s: any) =>
      s.IsDone && !s.IsPaymentCollected && s.Amount > 0 && s.PaymentCollectorPaId === this.paId);

    if (unpaid.length > 0) {
      const names = unpaid.map((s: any) => s.DoseName).join(', ');
      const alert = await this.alertController.create({
        header: 'Payment Pending',
        message: 'Please record payment for: ' + names + '. Use the money icon on the vaccine page first.',
        buttons: [{ text: 'OK', role: 'cancel' }]
      });
      await alert.present();
      return;
    }

    const confirm = await this.alertController.create({
      header: 'Mark as Done',
      message: 'Mark assignment for ' + a.Name + ' as done? This will move it to Pending Cash Handover for the doctor to confirm.',
      buttons: [
        { text: 'Back', role: 'cancel' },
        { text: 'Mark Done', handler: () => { this.doMarkAssignmentDone(a.AssignmentId); } }
      ]
    });
    await confirm.present();
  }

  private async doMarkAssignmentDone(assignmentId: number) {
    const loading = await this.loadingController.create({ message: 'Marking done...' });
    await loading.present();
    this.paService.markAssignmentDone(assignmentId, this.paId).subscribe(
      res => {
        loading.dismiss();
        if (res && res.IsSuccess) {
          this.toastService.create('Marked as done — pending cash handover', 'success');
          if (this.paId) { this.loadAll(this.paId); }
        } else {
          this.toastService.create((res && res.Message) || 'Mark done failed', 'danger');
        }
      },
      () => {
        loading.dismiss();
        this.toastService.create('Mark done failed', 'danger');
      }
    );
  }

  // "Complete" — the final completion action (Complete endpoint): gates on ALL pinned
  // schedules being paid. Only reachable once an assignment is already at Pending
  // Handover — a card can't jump straight from "new" to fully completed without the
  // doctor being told a handover is pending first.
  async confirmComplete(assignment: any) {
    if (this.stage(assignment) !== 'pendingHandover') { return; }
    if (this.hasUnpaidSchedules(assignment) && this.needsGrowthBeforePayment(assignment)) {
      const gAlert = await this.alertController.create({
        header: 'Growth Not Recorded',
        message: 'Record at least one of weight, height or OFC (or mark Not measured) on the child\'s vaccine page first, using the payment icon. Then come back to complete.',
        buttons: [{ text: 'OK', role: 'cancel' }]
      });
      await gAlert.present();
      return;
    }
    if (this.hasUnpaidSchedules(assignment)) {
      const alert = await this.alertController.create({
        header: 'Record Payment Mode',
        message: 'Select how the patient paid. This is required before completing the assignment.',
        inputs: [
          { type: 'radio', label: 'Cash', value: 'Cash', checked: true },
          { type: 'radio', label: 'Online', value: 'Online' },
        ],
        buttons: [
          { text: 'Cancel', role: 'cancel' },
          {
            text: 'Confirm & Continue',
            handler: async (selectedMode: string) => {
              const ok = await this.recordPaymentModeForAll(assignment, selectedMode || 'Cash');
              if (ok) { this.proceedToGrowthCheck(assignment); }
            }
          }
        ]
      });
      await alert.present();
    } else {
      this.proceedToGrowthCheck(assignment);
    }
  }

  private async recordPaymentModeForAll(assignment: any, mode: string): Promise<boolean> {
    const paId = this.paId;
    const unpaid = (assignment.Schedules || []).filter(function(s: any) {
      return s.IsDone && !s.IsPaymentCollected && s.Amount > 0 && s.PaymentCollectorPaId === paId;
    });
    if (unpaid.length === 0) { return true; }
    const loading = await this.loadingController.create({ message: 'Recording payment...' });
    await loading.present();
    return new Promise(resolve => {
      let settled = false;
      const done = (ok: boolean) => { if (!settled) { settled = true; loading.dismiss(); resolve(ok); } };
      const next = (index: number) => {
        if (index >= unpaid.length) { done(true); return; }
        this.scheduleService.recordPaymentMode(unpaid[index].Id, { PaymentMode: mode, CallerUserId: this.callerUserId, SecurityStamp: this.securityStamp }).subscribe(
          res => {
            if (res && res.IsSuccess) {
              // Mark only this schedule as paid once server confirms
              unpaid[index].IsPaymentCollected = true;
              unpaid[index].PaymentMode = mode;
              next(index + 1);
            } else {
              this.toastService.create((res && res.Message) || 'Failed to record payment', 'danger');
              done(false);
            }
          },
          () => {
            this.toastService.create('Failed to record payment mode', 'danger');
            done(false);
          }
        );
      };
      next(0);
    });
  }

  private async proceedToGrowthCheck(assignment: any) {
    const missingGrowth = this.getMissingGrowthVaccines(assignment);
    if (missingGrowth.length > 0) {
      const alert = await this.alertController.create({
        header: 'Growth Not Recorded',
        message: 'Growth parameters not entered for: ' + missingGrowth.join(', ') + '. Continue anyway?',
        buttons: [
          { text: 'Go Back', role: 'cancel' },
          { text: 'Complete Anyway', handler: () => { this.completeAssignment(assignment.AssignmentId); } }
        ]
      });
      await alert.present();
    } else {
      this.completeAssignment(assignment.AssignmentId);
    }
  }

  async completeAssignment(assignmentId: number) {
    const loading = await this.loadingController.create({ message: 'Updating...' });
    await loading.present();
    this.paService.completeAssignment(assignmentId).subscribe(
      async res => {
        loading.dismiss();
        if (res && res.IsSuccess) {
          this.toastService.create('Assignment completed', 'success');
          if (this.paId) { this.loadAll(this.paId); }
        } else {
          this.toastService.create(res.Message || 'Failed to complete', 'danger');
        }
      },
      () => {
        loading.dismiss();
        this.toastService.create('Failed to complete assignment', 'danger');
      }
    );
  }

  // Cancel visit (PA_CANCEL_REDESIGN_SPEC.md §4.1). Nothing given: a reason sheet, where
  // "Family wants another day" moves the visit instead. Doses given: Refused at home, unchanged.
  cancelSheet: any = null;
  cancelCode: string = null;     // MOVE | CANT_REACH | NOT_AVAILABLE | OTHER
  cancelNote = '';
  moveDate = '';
  cancelBusy = false;

  async confirmCancel(assignment: any) {
    if (this.hasGivenOrPaidSchedules(assignment)) {
      await this.confirmRefusal(assignment);
      return;
    }
    this.cancelSheet = assignment;
    this.cancelCode = null;
    this.cancelNote = '';
    this.moveDate = '';
    this.cancelBusy = false;
  }

  closeCancelSheet() { if (!this.cancelBusy) { this.cancelSheet = null; } }

  pickCancelCode(code: string) { this.cancelCode = code; }

  get minMoveDate(): string { return this.todayKey(); }

  cancelSheetValid(): boolean {
    if (!this.cancelSheet || !this.cancelCode || this.cancelBusy) { return false; }
    if (this.cancelCode === 'MOVE') {
      return !!this.moveDate && this.moveDate >= this.todayKey()
        && (!this.cancelSheet.TargetDate || this.moveDate !== this.dayKeyOf(this.cancelSheet.TargetDate));
    }
    if (this.cancelCode === 'OTHER') { return this.cancelNote.trim().length > 0; }
    return true;
  }

  submitCancelSheet() {
    if (!this.cancelSheetValid()) { return; }
    const a = this.cancelSheet;
    this.cancelBusy = true;
    if (this.cancelCode === 'MOVE') {
      const date = this.moveDate;
      this.paService.paMoveVisit(a.AssignmentId, date, this.callerUserId, this.securityStamp).subscribe(
        res => {
          this.cancelBusy = false;
          if (res && res.IsSuccess) {
            this.cancelSheet = null;
            this.toastService.create('Visit moved to ' + formatDay(date, 'dd MMM'), 'success');
            if (this.paId) { this.loadAll(this.paId); }
          } else {
            this.toastService.create((res && res.Message) || 'Failed to move the visit', 'danger');
          }
        },
        () => { this.cancelBusy = false; this.toastService.create('Failed to move the visit', 'danger'); }
      );
      return;
    }
    this.cancelAssignment(a.AssignmentId, this.cancelCode, this.cancelNote.trim());
  }

  async confirmRefusal(assignment: any) {
    const alert = await this.alertController.create({
      header: 'Cancel Assignment',
      message: `Vaccines were already given to ${assignment.Name}. Send a cancellation request to the doctor? When the doctor approves, the visit is reversed: doses go back to not given, stock is restored and the invoice is deleted and any recorded payment is cleared.`,
      inputs: [{ name: 'reason', type: 'text', placeholder: 'Reason (optional)' }],
      buttons: [
        { text: 'Never Mind', role: 'cancel' },
        {
          text: 'Send to Doctor',
          handler: async (data) => { await this.requestRefusal(assignment.AssignmentId, data.reason || ''); }
        }
      ]
    });
    await alert.present();
  }

  async requestRefusal(assignmentId: number, reason: string) {
    const user = await this.storage.get(environment.USER);
    if (!user) return;
    const loading = await this.loadingController.create({ message: 'Sending...' });
    await loading.present();
    this.paService.requestRefusal(assignmentId, Number(user.PAId), reason).subscribe(
      res => {
        loading.dismiss();
        if (res && res.IsSuccess) {
          this.toastService.create('Sent to the doctor for approval', 'success');
          const row = this.assignments.find(a => a.AssignmentId === assignmentId);
          if (row) { row.RefusalPending = true; }
        } else {
          this.toastService.create((res && res.Message) || 'Failed to send', 'danger');
        }
      },
      () => {
        loading.dismiss();
        this.toastService.create('Failed to send the request', 'danger');
      }
    );
  }

  cancelAssignment(assignmentId: number, reasonCode: string, note: string) {
    this.paService.cancelAssignment(assignmentId, 'PA', Number(this.paId), note, reasonCode, this.callerUserId, this.securityStamp).subscribe(
      res => {
        this.cancelBusy = false;
        if (res && res.IsSuccess) {
          this.cancelSheet = null;
          this.toastService.create('Visit cancelled. The doctor is told.', 'success');
          this.assignments = this.assignments.filter(a => a.AssignmentId !== assignmentId);
        } else {
          this.toastService.create((res && res.Message) || 'Failed to cancel', 'danger');
        }
      },
      () => { this.cancelBusy = false; this.toastService.create('Failed to cancel', 'danger'); }
    );
  }
}
