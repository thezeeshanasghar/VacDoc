import { Component } from '@angular/core';
import { AlertController, LoadingController, Platform } from '@ionic/angular';
import { Storage } from '@ionic/storage';
import { PaService } from 'src/app/services/pa.service';
import { ScheduleService } from 'src/app/services/schedule.service';
import { StockService } from 'src/app/services/stock.service';
import { ToastService } from 'src/app/shared/toast.service';
import { environment } from 'src/environments/environment';
import { diffDays, formatDay, parseDay, parseInstant, today as todayDay, weekdayOf } from 'src/app/shared/time';
import { buildRows, dayKeyOf, handoverTotal, PaRow, PaTab } from 'src/app/shared/pa-tabs';

@Component({
  selector: 'app-assignments',
  templateUrl: './assignments.page.html',
  styleUrls: ['./assignments.page.scss'],
})
export class AssignmentsPage {
  assignments: any[] = [];
  pendingDirectSales: any[] = [];
  completedDirectSales: any[] = [];
  private reconRows: any[] = [];
  // Every row of the page (assignments, sales, unlinked invoices), sorted, each in exactly one tab. See shared/pa-tabs.ts.
  rows: PaRow[] = [];
  loading: boolean = false;
  paId: number = null;
  tab: PaTab = 'todo';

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

      this.assignments = (assignRes && assignRes.IsSuccess) ? (assignRes.ResponseData || []) : [];

      if (reconRes && reconRes.IsSuccess && reconRes.ResponseData) {
        this.totalPayable = reconRes.ResponseData.TotalPending || 0;
        this.reconRows = reconRes.ResponseData.Rows || [];
      } else {
        this.totalPayable = 0;
        this.reconRows = [];
      }

      this.pendingDirectSales = (pendingDsRes && pendingDsRes.IsSuccess) ? (pendingDsRes.ResponseData || []) : [];
      this.completedDirectSales = (completedDsRes && completedDsRes.IsSuccess) ? (completedDsRes.ResponseData || []) : [];
      this.rebuild();
    } catch (e) {
      this.toastService.create('Failed to load assignments', 'danger');
    } finally {
      this.loading = false;
    }
  }

  private rebuild() {
    this.rows = buildRows({ assignments: this.assignments, recon: this.reconRows,
      pendingSales: this.pendingDirectSales, doneSales: this.completedDirectSales }, this.paId);
  }

  // Bottom sheet for the yes/no and Cash/Online questions (mock).
  ask: { title: string, text: string, buttons: { text: string, run: () => void }[] } = null;

  answer(b: { run: () => void }) { this.ask = null; b.run(); }

  confirmRecordDirectSalePayment(sale: any) {
    this.ask = {
      title: 'How did they pay?', text: (sale.ClientName || 'Client') + ' · ' + this.rs(sale.Amount),
      buttons: ['Cash', 'Online'].map(mode => ({ text: mode, run: () => { this.recordDirectSalePayment(sale, mode); } }))
    };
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
          this.rebuild();
          this.toastService.create('Payment recorded. Now mark it done.');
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

  confirmMarkDirectSaleDone(sale: any) {
    this.ask = {
      title: 'Mark as done?', text: (sale.ClientName || 'Client') + ' · ' + this.rs(sale.Amount) + '. This moves to Handover for the doctor to confirm.',
      buttons: [{ text: 'Yes, mark done', run: () => { this.markDirectSaleDone(sale); } }]
    };
  }

  private async markDirectSaleDone(sale: any) {
    const loading = await this.loadingController.create({ message: 'Updating...' });
    await loading.present();
    this.stockService.markDirectSaleDone(sale.SaleBillNo).subscribe(
      res => {
        loading.dismiss();
        if (res && res.IsSuccess) {
          this.pendingDirectSales = this.pendingDirectSales.filter(s => s.SaleBillNo !== sale.SaleBillNo);
          this.toastService.create('Moved to Handover. Waiting for the doctor.');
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

  private todayKey(): string { return todayDay(); }

  private dayKeyOf(d: string): string { return dayKeyOf(d); }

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
    this.ask = {
      title: 'Visit completed?', text: 'Finish the visit for ' + a.Name + '? The money moves to Handover for the doctor to confirm.',
      buttons: [{ text: 'Visit completed', run: () => { this.completeVisit(a); } }]
    };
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

  get hasAnyRows(): boolean { return this.rows.length > 0; }

  // ── Tabs ────────────────────────────────────────────────────────────────────
  setTab(t: PaTab) { this.rebuild(); this.tab = t; }
  tabCount(t: PaTab): number { return this.rows.filter(r => r.tab === t).length; }
  get overdueCount(): number {
    return this.rows.filter(r => r.tab === 'todo' && r.kind === 'assignment' && this.urgency(r.data) === 'overdue').length;
  }
  get handoverSum(): number { return handoverTotal(this.rows); }
  get nextDate(): string {
    const next = this.rows.find(r => r.tab === 'upcoming');
    return next ? formatDay(next.data.TargetDate, 'd MMM') : '';
  }
  rs(n: number): string { return 'Rs ' + Math.round(Number(n) || 0).toLocaleString('en-US'); }
  trackRow(_: number, r: PaRow): string { return r.key; }

  // Upcoming jobs given to this PA in the last 48 h: one line on To do; tapping opens Upcoming.
  get newLater(): any[] {
    const cutoff = Date.now() - 48 * 3600 * 1000;
    return this.rows.filter(r => {
      const at = r.tab === 'upcoming' && parseInstant(r.data.AssignedAt);
      return !!at && at.getTime() >= cutoff;
    }).map(r => r.data);
  }
  get newLaterLine(): string {
    const list = this.newLater;
    const names = list.slice(0, 2).map(a => String(a.Name || '').trim().split(/\s+/)[0] + ', ' + formatDay(a.TargetDate, 'EEE d MMM'));
    return names.join(' · ') + (list.length > 2 ? ' · +' + (list.length - 2) + ' more' : '');
  }

  // ── Card text ───────────────────────────────────────────────────────────────
  rowName(r: PaRow): string {
    return (r.kind === 'assignment' ? r.data.Name : (r.kind === 'sale' ? r.data.ClientName : r.data.PatientName)) || (r.kind === 'sale' ? 'Client' : 'Patient');
  }
  rowSub(r: PaRow): string {
    if (r.kind === 'sale') { return 'Direct sale · ' + formatDay(r.data.Date, 'd MMM'); }
    if (r.kind === 'invoice') { return 'Invoice · ' + formatDay(r.data.Date, 'd MMM'); }
    return this.doseNames(r.data) || 'No vaccines listed';
  }
  initial(r: PaRow): string { return r.kind === 'assignment' ? this.rowName(r).trim().charAt(0).toUpperCase() : 'Rs'; }
  sinceText(r: PaRow): string {
    return r.sinceLabel + ' ' + (r.waitDays === 0 ? 'today'
      : formatDay(r.since, 'd MMM') + ' · ' + r.waitDays + (r.waitDays === 1 ? ' day' : ' days'));
  }
  overdueDays(a: any): string {
    const n = diffDays(this.todayKey(), this.dayKeyOf(a.TargetDate));
    return n + (n === 1 ? ' day' : ' days');
  }
  // Given names, only when some doses are still to give.
  partGiven(a: any): string {
    const n = this.givenCount(a);
    if (!n || n === (a.Schedules || []).length) { return ''; }
    return a.Schedules.filter((s: any) => s.IsDone).map((s: any) => s.DoseName).join(', ');
  }
  collectedText(r: PaRow): string {
    return this.rs(r.amount) + ' collected' + (r.partial ? ' (vaccines only)' : '') + '. '
      + (r.kind === 'assignment' && r.data.IsScheduledVisit ? 'Finish the visit to hand it over.' : 'Hand it over.');
  }
  collectedAction(r: PaRow) {
    if (r.kind === 'sale') { this.confirmMarkDirectSaleDone(r.data); return; }
    if (r.data.IsScheduledVisit) { this.promptCompleteVisit(r.data); return; }
    this.promptMarkDone(r.data);
  }

  private doseNames(a: any): string {
    const names = (a.Schedules || []).map(function(s: any) { return s.DoseName; }).filter(function(n: any) { return !!n; });
    return names.join(', ');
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
    this.rows.filter(r => r.kind !== 'assignment').map(r => r.data)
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

  get filtersActive(): boolean { return !!this.searchText.trim() || !!this.dateKey; }

  // While searching / date-filtering, results span all tabs so an enabled date never lands on an empty list.
  get visibleRows(): PaRow[] {
    if (!this.filtersActive) { return this.rows.filter(r => r.tab === this.tab); }
    return this.rows.filter(r => r.kind === 'assignment'
      ? this.textMatch(r.data.Name, r.data.FatherName) && this.dateMatch(this.assignmentGivenKeys(r.data))
      : this.textMatch(this.rowName(r)) && this.dateMatch(r.data.Date ? [this.dayKeyOf(r.data.Date)] : []));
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

  // The parent's pin when the booking has one, else a search for the typed address.
  mapUrl(a: any): string {
    if (/^https?:\/\//i.test(a.BookingLocation || '')) { return a.BookingLocation; }
    const q = [a.BookingAddress, a.BookingCity].filter((x: string) => !!x).join(', ');
    return a.BookingAddress ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q) : '';
  }

  openMap(a: any) {
    const url = this.mapUrl(a);
    if (url) { window.open(url, '_system'); }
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

    const row = this.rows.find(r => r.kind === 'assignment' && r.data === a);
    this.ask = {
      title: 'Mark as done?', text: a.Name + (row && row.amount ? ' · ' + this.rs(row.amount) : '') + '. This moves to Handover for the doctor to confirm.',
      buttons: [{ text: 'Yes, mark done', run: () => { this.doMarkAssignmentDone(a.AssignmentId); } }]
    };
  }

  private async doMarkAssignmentDone(assignmentId: number) {
    const loading = await this.loadingController.create({ message: 'Marking done...' });
    await loading.present();
    this.paService.markAssignmentDone(assignmentId, this.paId).subscribe(
      res => {
        loading.dismiss();
        if (res && res.IsSuccess) {
          this.toastService.create('Moved to Handover. Waiting for the doctor.', 'success');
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
          if (row) { row.RefusalPending = true; this.rebuild(); }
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
          this.rebuild();
        } else {
          this.toastService.create((res && res.Message) || 'Failed to cancel', 'danger');
        }
      },
      () => { this.cancelBusy = false; this.toastService.create('Failed to cancel', 'danger'); }
    );
  }
}
