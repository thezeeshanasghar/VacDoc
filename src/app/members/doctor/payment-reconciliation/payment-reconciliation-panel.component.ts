import { Component, Input, OnChanges, OnDestroy, OnInit, SimpleChanges } from '@angular/core';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';
import { AlertController, LoadingController } from '@ionic/angular';
import { Storage } from '@ionic/storage';
import { PaService } from 'src/app/services/pa.service';
import { StockService } from 'src/app/services/stock.service';
import { ToastService } from 'src/app/shared/toast.service';
import { environment } from 'src/environments/environment';
import { formatDay, formatInstant, nowInstant } from 'src/app/shared/time';
import { PaymentProofService } from 'src/app/services/payment-proof.service';

// One card per PA on the Cash tab (built once per load, never inside the template).
interface PaCard {
  PaId: number;
  PaName: string;
  Holds: number;             // server cash-in-hand: collected cash minus confirmed handovers
  Handovers: any[];          // pending handovers waiting for the doctor
  Invoices: PaymentRow[];    // unconfirmed invoices ready to confirm
  Deleted: PaymentRow[];     // invoices of deleted patients: the doctor cancels them (no Confirm)
  Decisions: PaymentRow[];   // rows carrying a pending edit / ungive to approve or reject
  DirectSales: PaymentRow[]; // unconfirmed direct sales
  AwaitingInvoice: number;   // visits given with no invoice yet
}

interface PaymentRow {
  InvoiceSubmissionId: number;
  ScheduleId: number;       // alias = InvoiceSubmissionId, kept for backwards compat
  // Set when this Invoice row has a pending PA/Manager edit or ungive folded onto it —
  // Approve/Reject act on THIS row instead of a separate UngiveReversal/EditReversal row.
  AmendmentId?: number;
  PendingAmendmentType?: 'UngiveReversal' | 'EditReversal';
  AssignmentId?: number;    // PAAssignment.Id — used for "delete assignment" cascade
  DirectSaleBillNo?: string; // set when RowType is DirectSale
  RowType: 'Invoice' | 'UngiveReversal' | 'EditReversal' | 'AwaitingInvoice' | 'DirectSale';
  Date: string;
  AssignedAt?: string;
  EnteredAt?: string;       // when the PA entered the invoice
  IsBackDated?: boolean;    // visit date is a day or more before the entry date
  ChildType?: string;       // regular | epiplus | travel | special (blank for direct sales)
  OutsidePeriod?: boolean;  // shown only because it is unconfirmed; outside the chosen period
  PatientName: string;
  PatientDeleted?: boolean;  // the patient no longer exists (name comes from the delete audit)
  Vaccines: string;
  Amount: number;
  OldAmount?: number;
  NewAmount?: number;
  PaymentMode: string;
  IsConfirmed: boolean;
  ConfirmedAt?: string;
  InvoiceStatus?: string;
  HasPendingAmendment?: boolean;
  // A PA ungave a dose on this invoice and the doctor has not decided it; the dose is still not given.
  HasUngivePending?: boolean;
  UngivePendingLogId?: number;
  PendingHandover?: boolean;
  HandoverDoneAt?: string;
  HasUnbilledPayment?: boolean; // AwaitingInvoice rows only — cash already collected, no invoice yet
  IsRecordOnly?: boolean;       // AwaitingInvoice rows only — no invoice, brand or fee on any dose: Approve, not Confirm
  RecordApproved?: boolean;     // doctor approved the record-only entry (void server-side if money appears)
  RecordApprovedAt?: string;
  RecordDoses?: { Name: string; GivenDate: string }[];
  IsPaymentCollected?: boolean; // DirectSale rows only — false until PA records Cash/Online
  PaId: number;
  PaName: string;
  ClinicId: number;
  ClinicName: string;
  // Growth flag (Invoice rows, PA-given regular doses on/after the server's cutoff). Display only.
  GrowthTotal?: number;
  GrowthMissing?: number;
  GrowthNotMeasured?: number;
  GrowthMissingVaccines?: string;
  GrowthNotMeasuredBy?: string;
  GrowthNotMeasuredAt?: string;
  // Visit fee breakdown (Invoice rows). NoVisitFee is a warning only — Confirm stays allowed.
  ConsultationFee?: number;
  VaccineAmount?: number;
  NoVisitFee?: boolean;
  LastEditOld?: number;
  LastEditNew?: number;
  LastEditBy?: string;
  LastEditAt?: string;
}

interface GrowthPaStat { PaId: number; PaName: string; Missing: number; NotMeasured: number; Total: number; }

@Component({
  selector: 'app-payment-reconciliation-panel',
  templateUrl: './payment-reconciliation-panel.component.html',
  styleUrls: ['./payment-reconciliation-panel.component.scss'],
})
// The "Cash" tab of PA Assignment Tracking. Clinic/PA scope comes from the tracking page's own
// filter bar, so this panel has no header or clinic/PA pickers of its own.
export class PaymentReconciliationPanelComponent implements OnInit, OnChanges, OnDestroy {
  @Input() clinicId: number | null = null;
  @Input() paId: number | null = null;
  doctorId: number | null = null;
  private ready = false;

  selectedClinicId: number | null = null;

  selectedPaId: number | null = null;
  fromDate: string = '';
  toDate: string = '';
  // 'entered' = date the PA entered the invoice, 'visit' = date the dose was given.
  dateBasis: 'entered' | 'visit' = 'entered';
  searchQuery: string = '';
  selectedStatus: string = 'all';
  // Growth flag filters (spec: GROWTH_FLAG_SPEC.md). Chips never block Confirm.
  // Every filter below is multi-select: values inside one filter are OR, separate filters are AND.
  growthFilters: string[] = [];
  growthPaFilters: number[] = [];
  typeFilters: string[] = [];
  typeOptions = [
    { key: 'regular', label: 'Regular' },
    { key: 'epiplus', label: 'EPI Plus' },
    { key: 'travel', label: 'Travel' },
    { key: 'special', label: 'Customize' }
  ];
  // Strict date range by default; unconfirmed rows outside it are opt-in (banner / checkbox).
  includeOutside = false;
  growthMissingRows = 0;
  growthNotMeasuredRows = 0;
  growthPaStats: GrowthPaStat[] = [];

  allRows: PaymentRow[] = [];
  filteredRows: PaymentRow[] = [];
  selectedIds: Set<number> = new Set();
  // Direct-sale rows ticked for bulk confirm. Keyed by DirectSaleBillNo, NOT ScheduleId, so a sale can
  // never collide with an invoice's schedule id.
  selectedSaleBills: Set<string> = new Set();
  // Record-only (no money) rows picked for "Approve Selected". Keyed by AssignmentId, NOT ScheduleId:
  // an Awaiting Invoice row's ScheduleId is its assignment id and could collide with a real schedule id.
  selectedRecordIds: Set<number> = new Set();

  loading: boolean = false;

  pendingReversals: any[] = [];
  pendingHandovers: any[] = [];
  outstanding: any[] = [];
  outstandingLoaded = false;
  cashView: 'pa' | 'all' = 'pa';
  cards: PaCard[] = [];
  private callerUserId: number = null;
  private securityStamp: string = null;

  // Online payment screenshots + daily Online match (doctor login only; ONLINE_PAYMENT_PROOF_SPEC.md)
  isDoctorLogin = false;
  proofEnabled = false;
  private proofByInvoice: { [id: number]: any } = {};
  private proofBySale: { [bill: string]: any } = {};
  matchOpen: any[] = [];
  matchDone: any[] = [];
  matchInput: { [day: string]: { bank: string, reason: string, busy: boolean } } = {};
  // Confirm box for an Online row
  box: PaymentRow = null;
  boxProof: any = null;
  boxImageUrl: SafeUrl = null;  // blob: URL marked safe, else Angular 8 renders unsafe:blob: (broken image)
  // Row thumbnails (approved mock): one picture per ProofId, fetched with the login token as a blob
  private thumbs: { [proofId: string]: SafeUrl } = {};
  private thumbRaw: string[] = [];
  private thumbBusy: { [proofId: string]: boolean } = {};
  boxImageNote = '';
  boxAmount = '';
  boxBusy = false;
  boxZoom = false;
  boxAsking = false;   // 'Ask for new photo' pressed: note field shown
  boxNote = '';

  constructor(
    private sanitizer: DomSanitizer,
    private proofService: PaymentProofService,
    private paService: PaService,
    private stockService: StockService,
    private storage: Storage,
    private toastService: ToastService,
    private alertController: AlertController,
    private loadingController: LoadingController,
  ) {}

  async ngOnInit() {
    // No date filter by default — shows every pending row regardless of how old its InvoiceDate is.
    // A today-only default silently hid invoices dated before today (live-verified 2026-08-27:
    // widening took Payment Reconciliation from 12 rows to 623 still-unconfirmed invoices).
    this.fromDate = '';
    this.toDate = '';
    this.selectedClinicId = this.clinicId;
    this.selectedPaId = this.paId;

    const user = await this.storage.get(environment.USER);
    if (user && user.DoctorId) {
      this.doctorId = Number(user.DoctorId);
    }
    this.callerUserId = user && user.Id ? Number(user.Id) : null;
    this.securityStamp = await this.storage.get(environment.SECURITY_STAMP);
    this.isDoctorLogin = !!(user && user.UserType === 'DOCTOR');
    this.ready = true;

    this.load();
    this.loadPendingReversals();
    this.loadPendingHandovers();
  }

  ngOnChanges(changes: SimpleChanges) {
    if (!this.ready || (!changes.clinicId && !changes.paId)) { return; }
    this.selectedClinicId = this.clinicId;
    this.selectedPaId = this.paId;
    this.load();
  }

  // Unconfirmed invoices outside the chosen period are still returned (so money can't hide);
  // this is what the banner above the table counts.
  get outsidePeriodRows(): PaymentRow[] {
    return this.allRows.filter(r => r.RowType === 'Invoice' && r.OutsidePeriod && !r.IsConfirmed);
  }
  // Rows the date range lets through (everything, unless the doctor opts in the outside-period ones).
  private get periodRows(): PaymentRow[] {
    return this.includeOutside ? this.allRows : this.allRows.filter(r => !r.OutsidePeriod);
  }
  typeCount(key: string): number {
    return this.periodRows.filter(r => r.ChildType === key).length;
  }
  isTypeOn(key: string): boolean { return this.typeFilters.indexOf(key) >= 0; }
  toggleType(key: string) {
    const i = this.typeFilters.indexOf(key);
    if (i >= 0) { this.typeFilters.splice(i, 1); } else { this.typeFilters.push(key); }
    this.applySearch(true);
  }
  clearTypes() {
    this.typeFilters = [];
    this.applySearch(true);
  }
  setIncludeOutside(v: boolean) {
    this.includeOutside = v;
    this.applySearch(true);
  }
  typeLabel(key: string): string {
    const o = this.typeOptions.filter(t => t.key === key)[0];
    return o ? o.label : '';
  }
  // Cards that depend on the server's whole-ledger figures only apply when no date/type narrowing is on.
  get scopedView(): boolean {
    return !!(this.fromDate || this.toDate || this.typeFilters.length);
  }
  get outsidePeriodTotal(): number {
    return this.outsidePeriodRows.reduce((sum, r) => sum + (r.Amount || 0), 0);
  }

  onFilterChange() {
    this.load();
  }

  // Bin on every Invoice / Awaiting Invoice row: shortcut for the tracking tabs' "Reverse everything"
  // (same DELETE PAAssignment, FullReset). No reason is asked; the audit row records where it came from.
  async confirmReverseAll(row: PaymentRow, skipRecordGuard?: boolean) {
    if (!row.AssignmentId) {
      this.toastService.create('No assignment linked to this row', 'warning');
      return;
    }
    // Record-only rows hold no money: Reverse everything would un-give real past records.
    if (row.IsRecordOnly && !skipRecordGuard) {
      const n = (row.RecordDoses || []).length;
      const guard = await this.alertController.create({
        header: 'This row has no money',
        message: 'The bin reverses everything: it would un-give ' + n + ' vaccine' + (n === 1 ? '' : 's') +
          ' and remove ' + (n === 1 ? 'it' : 'them') + ' from the child\'s record. These are past records moved from paper, so that is almost never what you want.<br><br>Use <b>Approve</b> to clear it from the queue and keep the record.',
        inputs: [{ name: 'typed', type: 'text', placeholder: 'Type REVERSE to reverse anyway' }],
        buttons: [
          { text: 'OK, use Approve', role: 'cancel' },
          {
            text: 'Reverse anyway',
            cssClass: 'alert-btn-danger',
            handler: (data: any) => {
              if (data && String(data.typed || '').trim().toUpperCase() === 'REVERSE') {
                this.confirmReverseAll(row, true);
                return true;
              }
              this.toastService.create('Type REVERSE to continue', 'warning');
              return false;
            }
          }
        ]
      });
      await guard.present();
      return;
    }
    const pa = (row.PaName || 'The PA').replace(/^.*\(|\)$/g, '').split(' ')[0] || 'The PA';
    const lines: string[] = ['All doses of this visit ungiven, stock returned to the clinic.'];
    lines.push(row.RowType === 'AwaitingInvoice' ? 'No invoice exists yet, nothing to delete.' : 'The invoice (PKR ' + row.Amount + ') is deleted.');
    if (row.IsConfirmed) {
      lines.push('<b>You already confirmed this cash.</b> ' + pa + '\'s handed-over total is NOT reduced, so the ledger will show PKR ' + row.Amount + ' more handed over than collected. Settle it with "± Adjust Payable" if the money goes back.');
    }
    lines.push('Assignment closed. ' + pa + ' is notified. This cannot be undone.');
    const alert = await this.alertController.create({
      header: 'Reverse everything: ' + row.PatientName,
      message: lines.join('<br><br>'),
      buttons: [
        { text: 'Keep', role: 'cancel' },
        {
          text: 'Reverse everything',
          cssClass: 'alert-btn-danger',
          handler: async () => {
            const loading = await this.loadingController.create({ message: 'Reversing...' });
            await loading.present();
            const reason = 'Reversed from Cash table' + (row.IsConfirmed ? ' (cash already confirmed)' : '');
            this.paService.deleteAssignment(row.AssignmentId!, this.doctorId!, 'FullReset', reason, !!skipRecordGuard).subscribe(
              res => {
                loading.dismiss();
                if (res && res.IsSuccess) {
                  this.toastService.create('Visit reversed', 'success');
                  this.load();
                } else {
                  this.toastService.create((res && res.Message) || 'Failed to reverse', 'danger');
                }
              },
              () => { loading.dismiss(); this.toastService.create('Failed to reverse', 'danger'); }
            );
          }
        }
      ]
    });
    await alert.present();
  }

  async confirmDeleteDirectSale(row: PaymentRow) {
    const alert = await this.alertController.create({
      header: 'Reverse Sale',
      message: `Reverse direct sale ${row.DirectSaleBillNo} for ${row.PatientName}? This will undo the sale and restore stock. Cannot be undone.`,
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Reverse',
          cssClass: 'alert-btn-danger',
          handler: async () => {
            const loading = await this.loadingController.create({ message: 'Reversing...' });
            await loading.present();
            this.stockService.deleteDirectSale(row.ScheduleId, { callerUserId: this.callerUserId, securityStamp: this.securityStamp }).subscribe(
              res => {
                loading.dismiss();
                if (res && res.IsSuccess) {
                  this.toastService.create('Sale reversed', 'success');
                  this.load();
                } else {
                  this.toastService.create((res && res.Message) || 'Failed to reverse', 'danger');
                }
              },
              () => { loading.dismiss(); this.toastService.create('Failed to reverse', 'danger'); }
            );
          }
        }
      ]
    });
    await alert.present();
  }

  load() {
    this.selectedRecordIds = new Set();
    if (!this.doctorId) { return; }
    this.loading = true;
    this.selectedIds = new Set();
    this.selectedSaleBills = new Set();

    this.paService.getPaymentReconciliation(
      this.doctorId,
      this.selectedClinicId || undefined,
      this.selectedPaId || undefined,
      this.fromDate || undefined,
      this.toDate || undefined,
      this.dateBasis
    ).subscribe(
      res => {
        this.loading = false;
        if (res && res.IsSuccess && res.ResponseData) {
          this.allRows = res.ResponseData as PaymentRow[];
          this.loadProofStatus();
        } else if (res && res.IsSuccess && Array.isArray(res.ResponseData)) {
          this.allRows = res.ResponseData;
        } else {
          // Fallback: flatten daily summary into rows
          this.loadFallback();
          return;
        }
        this.applySearch();
      },
      () => {
        // Fallback if endpoint not yet available
        this.loadFallback();
      }
    );
  }

  // ---- Online payment screenshots + daily Online match ------------------------------------------

  loadProofStatus() {
    if (!this.isDoctorLogin) { return; }
    this.proofService.status().subscribe(
      res => {
        const d = res && res.IsSuccess ? res.ResponseData : null;
        this.proofEnabled = !!(d && d.Enabled);
        const byInv: { [id: number]: any } = {};
        const bySale: { [bill: string]: any } = {};
        if (d && d.Invoices) { d.Invoices.forEach(function (x) { byInv[x.InvoiceSubmissionId] = x; }); }
        if (d && d.Sales) { d.Sales.forEach(function (x) { bySale[x.SaleBillNo] = x; }); }
        this.proofByInvoice = byInv;
        this.proofBySale = bySale;
        if (this.proofEnabled) { this.loadMatch(); }
      },
      () => { this.proofEnabled = false; }
    );
  }

  // Proof status of a row, or null (no chip): fallback rows and payments before the start day have none.
  proofOf(r: PaymentRow): any {
    if (!this.proofEnabled || !r) { return null; }
    if (r.RowType === 'DirectSale') { return r.DirectSaleBillNo ? (this.proofBySale[r.DirectSaleBillNo] || null) : null; }
    if (r.RowType === 'Invoice') { return this.proofByInvoice[r.InvoiceSubmissionId || r.ScheduleId] || null; }
    return null;
  }

  proofChip(r: PaymentRow): string {
    const p = this.proofOf(r);
    if (!p) { return ''; }
    let t = p.ProofStatus === 'Screenshot' ? 'Screenshot'
      : p.ProofStatus === 'Deleted' ? 'Picture deleted (7 days)'
      : p.ProofStatus === 'NewPhotoAsked' ? 'New photo asked · waiting for ' + (r.PaName || 'PA')
      : 'No screenshot';
    if (p.SamePictureAs) { t = 'Same picture as ' + p.SamePictureAs; }
    if (p.Mixed) { t += ' · Mixed: part Online'; }
    return t;
  }

  proofChipClass(r: PaymentRow): string {
    const p = this.proofOf(r);
    if (!p) { return ''; }
    if (p.SamePictureAs) { return 'proof-chip proof-chip--bad'; }
    return p.ProofStatus === 'Screenshot' ? 'proof-chip proof-chip--ok' : 'proof-chip proof-chip--warn';
  }

  loadMatch() {
    this.proofService.getMatch().subscribe(
      res => {
        const d = res && res.IsSuccess ? res.ResponseData : null;
        this.matchOpen = d && d.Open ? d.Open : [];
        this.matchDone = d && d.Matched ? d.Matched.slice(0, 3) : [];
        const inp = this.matchInput;
        this.matchOpen.forEach(function (m) { if (!inp[m.Day]) { inp[m.Day] = { bank: '', reason: '', busy: false }; } });
      },
      () => { this.matchOpen = []; }
    );
  }

  matchPas(m: any): string {
    return (m.ByPa || []).map(function (x) { return x.Pa + ' ' + x.Count; }).join(', ');
  }

  matchDiff(m: any): number {
    const inp = this.matchInput[m.Day];
    const n = inp ? Number(String(inp.bank).replace(/[^0-9.]/g, '')) : NaN;
    if (!inp || inp.bank === '' || isNaN(n)) { return null; }
    return Math.round((n - m.Recorded) * 100) / 100;
  }

  saveMatch(m: any) {
    const inp = this.matchInput[m.Day];
    const diff = this.matchDiff(m);
    if (!inp || diff === null || inp.busy) { return; }
    if (diff !== 0 && !inp.reason.trim()) { this.toastService.create('The amounts differ. Write the reason.', 'warning'); return; }
    inp.busy = true;
    this.proofService.saveMatch(m.Day, Number(String(inp.bank).replace(/[^0-9.]/g, '')), inp.reason.trim()).subscribe(
      res => {
        inp.busy = false;
        if (res && res.IsSuccess) {
          this.toastService.create(res.Message || 'Matched', 'success');
          this.loadMatch();
        } else {
          this.toastService.create((res && res.Message) || 'Could not save', 'danger');
        }
      },
      () => { inp.busy = false; this.toastService.create('Could not save', 'danger'); }
    );
  }

  // Confirm box for an Online row (spec 4.2): picture, prefilled bank amount, Confirm Receipt.
  // Thumbnail on the Screenshot chip; fetched once per picture, only for rows on screen.
  thumbOf(r: PaymentRow): SafeUrl {
    const p = this.proofOf(r);
    if (!p || !p.ProofId || p.ProofStatus !== 'Screenshot') { return null; }
    if (this.thumbs[p.ProofId]) { return this.thumbs[p.ProofId]; }
    this.fetchPicture(p.ProofId);
    return null;
  }

  hasPicture(r: PaymentRow): boolean {
    const p = this.proofOf(r);
    return !!(p && p.ProofId && p.ProofStatus === 'Screenshot');
  }

  private fetchPicture(proofId: string, onFail?: (err: any) => void) {
    if (this.thumbBusy[proofId]) { return; }
    this.thumbBusy[proofId] = true;
    this.proofService.image(proofId).subscribe(
      blob => {
        const raw = URL.createObjectURL(blob);
        this.thumbRaw.push(raw);
        this.thumbs[proofId] = this.sanitizer.bypassSecurityTrustUrl(raw);
        if (this.box && this.boxProof && this.boxProof.ProofId === proofId) { this.boxImageUrl = this.thumbs[proofId]; this.boxImageNote = ''; }
      },
      err => {
        this.thumbBusy[proofId] = false;
        if (this.box && this.boxProof && this.boxProof.ProofId === proofId) {
          this.boxImageNote = err && err.status === 410 ? 'Picture deleted after 7 days' : 'Could not load the picture';
        }
        if (onFail) { onFail(err); }
      }
    );
  }

  // Click on the Screenshot chip: same box as Confirm. A confirmed row opens it to look only.
  openProof(row: PaymentRow) {
    this.openBox(row);
  }

  openBox(row: PaymentRow) {
    this.box = row;
    this.boxProof = this.proofOf(row);
    this.boxAmount = String(Math.round(row.Amount || 0));
    this.boxBusy = false;
    this.boxZoom = false;
    this.boxAsking = false;
    this.boxNote = '';
    this.boxImageUrl = null;
    this.boxImageNote = '';
    const p = this.boxProof;
    if (p && p.ProofId && p.ProofStatus === 'Screenshot') {
      if (this.thumbs[p.ProofId]) { this.boxImageUrl = this.thumbs[p.ProofId]; return; }
      this.boxImageNote = 'Loading picture…';
      this.thumbBusy[p.ProofId] = false; // retry if an earlier fetch failed
      this.fetchPicture(p.ProofId);
    } else {
      this.boxImageNote = p && p.ProofStatus === 'Deleted' ? 'Picture deleted after 7 days'
        : p && p.ProofStatus === 'NewPhotoAsked' ? 'New photo asked' + (p.NewPhotoNote ? ': "' + p.NewPhotoNote + '"' : '') + '. Waiting for ' + (row.PaName || 'the PA') + '.'
        : 'No screenshot';
    }
  }

  get boxCanAsk(): boolean {
    return !!(this.box && !this.box.IsConfirmed && this.boxProof && this.boxProof.ProofId && this.boxProof.ProofStatus === 'Screenshot');
  }

  // Ask for new photo: first press shows the note field, second press sends it. Payment is unchanged.
  boxAskNewPhoto() {
    if (!this.boxCanAsk || this.boxBusy) { return; }
    if (!this.boxAsking) { this.boxAsking = true; return; }
    const p = this.boxProof;
    const pa = (this.box && this.box.PaName) || 'the PA';
    this.boxBusy = true;
    this.proofService.askNewPhoto(p.ProofId, this.boxNote.trim()).subscribe(
      res => {
        this.boxBusy = false;
        if (res && res.IsSuccess) {
          this.closeBox();
          this.toastService.create('New photo asked from ' + pa + '. The payment is not cancelled.', 'success');
          this.loadProofStatus();
        } else {
          this.toastService.create((res && res.Message) || 'Could not ask for a new photo', 'danger');
        }
      },
      () => { this.boxBusy = false; this.toastService.create('Could not ask for a new photo', 'danger'); }
    );
  }

  get boxViewOnly(): boolean {
    return !!(this.box && this.box.IsConfirmed);
  }

  closeBox() {
    this.box = null;
    this.boxProof = null;
    this.boxImageUrl = null;
    this.boxZoom = false;
  }

  ngOnDestroy() {
    this.thumbRaw.forEach(function (u) { URL.revokeObjectURL(u); });
    this.thumbRaw = [];
    this.thumbs = {};
  }

  get boxDiff(): number {
    if (!this.box) { return 0; }
    const n = Number(String(this.boxAmount).replace(/[^0-9.]/g, ''));
    if (this.boxAmount === '' || isNaN(n)) { return 0; }
    return Math.round(n - (this.box.Amount || 0));
  }

  boxConfirm() {
    const row = this.box;
    if (!row || this.boxBusy || row.IsConfirmed) { return; }
    const n = Number(String(this.boxAmount).replace(/[^0-9.]/g, ''));
    const bank = this.boxAmount === '' || isNaN(n) ? null : n;
    this.boxBusy = true;
    const call = row.RowType === 'DirectSale'
      ? this.stockService.confirmDirectSale(row.DirectSaleBillNo, this.doctorId, this.callerUserId, this.securityStamp, bank)
      : this.paService.confirmInvoice(row.InvoiceSubmissionId || row.ScheduleId, this.doctorId, this.callerUserId, this.securityStamp, bank);
    call.subscribe(
      res => {
        this.boxBusy = false;
        if (res && res.IsSuccess) {
          row.IsConfirmed = true;
          row.ConfirmedAt = nowInstant().toISOString(); // time-ok
          this.closeBox();
          this.toastService.create('Payment confirmed', 'success');
          this.load();
        } else {
          this.toastService.create((res && res.Message) || 'Failed to confirm', 'danger');
        }
      },
      () => { this.boxBusy = false; this.toastService.create('Failed to confirm', 'danger'); }
    );
  }

  private loadFallback() {
    this.paService.getDailySummary(this.doctorId!, this.fromDate).subscribe(
      res => {
        this.loading = false;
        if (res && res.IsSuccess && res.ResponseData) {
          const rows: PaymentRow[] = [];
          const summary: any[] = res.ResponseData.Summary || [];
          summary.forEach((pa: any) => {
            (pa.Schedules || []).forEach((s: any) => {
              rows.push({
                RowType: 'Invoice' as const,
                InvoiceSubmissionId: s.ScheduleId,
                ScheduleId: s.ScheduleId,
                Date: s.Date || this.fromDate,
                PatientName: s.ChildName || '',
                Vaccines: s.VaccineName || '',
                Amount: s.Amount || 0,
                PaymentMode: s.PaymentMode || '',
                IsConfirmed: !!s.IsPaymentApproved,
                ConfirmedAt: s.ApprovedAt || null,
                PaId: pa.PaId,
                // Manager gave this dose; this PA only collected/recorded payment — flag it
                // the same way the primary reconciliation path's "Manager/(PA Name)" does.
                PaName: s.GivenByManagerId ? ('Manager/(' + (pa.PaName || '') + ')') : (pa.PaName || ''),
                ClinicId: s.ClinicId || 0,
                ClinicName: s.ClinicName || '',
              });
            });
          });
          if (res.ResponseData.DoctorEntry) {
            const doc = res.ResponseData.DoctorEntry;
            (doc.Schedules || []).forEach((s: any) => {
              rows.push({
                RowType: 'Invoice' as const,
                InvoiceSubmissionId: s.ScheduleId,
                ScheduleId: s.ScheduleId,
                Date: s.Date || this.fromDate,
                PatientName: s.ChildName || '',
                Vaccines: s.VaccineName || '',
                Amount: s.Amount || 0,
                PaymentMode: s.PaymentMode || '',
                IsConfirmed: !!s.IsPaymentApproved,
                ConfirmedAt: s.ApprovedAt || null,
                PaId: 0,
                PaName: 'Doctor (Self)',
                ClinicId: s.ClinicId || 0,
                ClinicName: s.ClinicName || '',
              });
            });
          }
          this.allRows = rows;
          this.applySearch();
        } else {
          this.allRows = [];
          this.filteredRows = [];
        }
      },
      () => {
        this.loading = false;
        this.allRows = [];
        this.filteredRows = [];
        this.toastService.create('Failed to load payment data', 'danger');
      }
    );
  }

  loadPendingReversals() {
    if (!this.doctorId) { return; }
    this.paService.getPendingReversals(this.doctorId).subscribe(
      res => {
        if (res && res.IsSuccess) { this.pendingReversals = res.ResponseData || []; }
      },
      () => {}
    );
  }

  loadPendingHandovers() {
    if (!this.doctorId) { return; }
    this.paService.getOutstanding(this.doctorId).subscribe(
      res => {
        if (res && res.IsSuccess && res.ResponseData) {
          this.pendingHandovers = res.ResponseData.PendingHandovers || [];
          this.outstanding = res.ResponseData.Outstanding || [];
          this.outstandingLoaded = true;
          this.buildCards();
        }
      },
      () => {}
    );
  }

  // Name for a PA id from whatever the page has loaded (payment rows, then cash-in-hand list).
  // Row PaName can be a "given by" label ("Doctor/(Ali)", "Manager/(Ali)", "(Ali)"), not the
  // PA's own name, so prefer the outstanding list and strip the label wrapper from rows.
  private plainPaName(label: string): string {
    const m = /^(?:Doctor|Manager)?\/?\((.*)\)$/.exec(label || '');
    return m ? m[1] : label;
  }

  paName(paId: number): string {
    const o = this.outstanding.find(x => x.PaId === paId && !!x.PaName);
    if (o) { return this.plainPaName(o.PaName); }
    const r = this.allRows.find(x => x.PaId === paId && !!x.PaName);
    return r ? this.plainPaName(r.PaName) : '';
  }

  getPendingHandoverForPa(paId: number): any {
    return this.pendingHandovers.find(h => h.PaId === paId) || null;
  }

  get panelPendingHandover(): any {
    if (!this.selectedPaId) { return null; }
    return this.getPendingHandoverForPa(this.selectedPaId);
  }

  // The cash must be counted before it is accepted: the entered amount has to equal what the PA
  // declared. A different amount is never partly accepted; the doctor sends it back instead.
  async confirmHandover(h: any) {
    const alert = await this.alertController.create({
      header: 'Cash Received',
      subHeader: this.paName(h.PaId),
      message: `The PA says Rs ${h.Amount}. Count the cash and enter what you actually received.`,
      inputs: [{ name: 'counted', type: 'number', placeholder: 'Amount counted (Rs)' }],
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Confirm',
          handler: (data) => {
            const counted = Number(data.counted);
            if (data.counted === '' || isNaN(counted)) {
              this.toastService.create('Enter the amount you counted', 'warning');
              return false;
            }
            if (counted !== Number(h.Amount)) {
              this.toastService.create(`Counted Rs ${counted} does not match Rs ${h.Amount}. Use Send back to return it to the PA.`, 'danger');
              return false;
            }
            this.paService.confirmHandover(h.Id, this.doctorId, counted).subscribe(
              res => {
                if (res && res.IsSuccess) {
                  this.toastService.create('Handover confirmed', 'success');
                  this.loadPendingHandovers();
                  this.load();
                } else {
                  this.toastService.create((res && res.Message) || 'Failed', 'danger');
                }
              },
              () => this.toastService.create('Failed to confirm', 'danger')
            );
          }
        }
      ]
    });
    await alert.present();
  }

  async rejectHandover(h: any) {
    const alert = await this.alertController.create({
      header: 'Send back to PA',
      subHeader: this.paName(h.PaId),
      message: `Rs ${h.Amount} will go back to the PA as not handed over.`,
      inputs: [{ name: 'note', type: 'text', placeholder: 'Reason (optional)' }],
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Reject',
          handler: (data) => {
            this.paService.rejectHandover(h.Id, data.note || '', this.doctorId).subscribe(
              res => {
                if (res && res.IsSuccess) {
                  this.toastService.create('Sent back to the PA', 'warning');
                  this.loadPendingHandovers();
                } else {
                  this.toastService.create(res.Message || 'Failed', 'danger');
                }
              },
              () => this.toastService.create('Failed to reject', 'danger')
            );
          }
        }
      ]
    });
    await alert.present();
  }

  async confirmApproveReversal(reversal: any) {
    // Stale: the dose was given again after the PA's ungive. The server refuses it too; only Reject is valid.
    if (reversal.IsStale) {
      this.toastService.create('This dose was given again, so this request is stale. Reject it.', 'warning');
      return;
    }
    const alert = await this.alertController.create({
      header: 'Approve Reversal',
      message: 'Approve this cancellation? The invoice amount will be reduced and the PA\'s payable decreased.\n\n' + (reversal.Notes || ''),
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Approve',
          handler: async () => {
            const loading = await this.loadingController.create({ message: 'Approving...' });
            await loading.present();
            this.paService.approveReversal(reversal.Id).subscribe(
              res => {
                loading.dismiss();
                if (res && res.IsSuccess) {
                  this.toastService.create('Reversal approved — payable adjusted', 'success');
                  this.pendingReversals = this.pendingReversals.filter((r: any) => r.Id !== reversal.Id);
                } else {
                  this.toastService.create((res && res.Message) || 'Failed', 'danger');
                }
              },
              () => { loading.dismiss(); this.toastService.create('Failed to approve', 'danger'); }
            );
          }
        }
      ]
    });
    await alert.present();
  }

  async confirmRejectReversal(reversal: any) {
    const alert = await this.alertController.create({
      header: 'Reject Reversal',
      message: 'Reject this request? The PA\'s payable will remain unchanged.\n\n' + (reversal.Notes || ''),
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Reject',
          cssClass: 'alert-btn-danger',
          handler: async () => {
            const loading = await this.loadingController.create({ message: 'Rejecting...' });
            await loading.present();
            this.paService.rejectReversal(reversal.Id).subscribe(
              res => {
                loading.dismiss();
                if (res && res.IsSuccess) {
                  this.toastService.create('Reversal rejected — payable unchanged', 'warning');
                  this.pendingReversals = this.pendingReversals.filter((r: any) => r.Id !== reversal.Id);
                } else {
                  this.toastService.create((res && res.Message) || 'Failed', 'danger');
                }
              },
              () => { loading.dismiss(); this.toastService.create('Failed to reject', 'danger'); }
            );
          }
        }
      ]
    });
    await alert.present();
  }

  async promptAdjust(forPaId?: number) {
    const paId = forPaId || this.selectedPaId;
    if (!paId) { return; }
    const paName = this.paName(paId) || 'Selected PA';
    // A PA's clinic is known when the scope names one, or when they only hold cash in one.
    const paClinics = this.outstanding.filter(o => o.PaId === paId).map(o => o.ClinicId);
    const clinicId = this.selectedClinicId || (paClinics.length === 1 ? paClinics[0] : 0);
    const alert = await this.alertController.create({
      header: 'Adjust Payable',
      subHeader: paName,
      message: 'Enter a positive amount to increase or negative to decrease the PA\'s payable.',
      inputs: [
        { name: 'amount', type: 'number', placeholder: 'Amount (e.g. -500 or 200)' },
        { name: 'reason', type: 'text', placeholder: 'Reason (required)' }
      ],
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Apply',
          handler: async (data) => {
            const amt = Number(data.amount);
            if (!amt || amt === 0) {
              this.toastService.create('Enter a non-zero amount', 'warning');
              return false;
            }
            if (!data.reason || !data.reason.trim()) {
              this.toastService.create('Reason is required', 'warning');
              return false;
            }
            const loading = await this.loadingController.create({ message: 'Applying...' });
            await loading.present();
            this.paService.adjustPayable(paId, this.doctorId!, clinicId, amt, data.reason.trim()).subscribe(
              res => {
                loading.dismiss();
                if (res && res.IsSuccess) {
                  this.toastService.create('Adjustment applied', 'success');
                  this.loadPendingHandovers();
                } else {
                  this.toastService.create((res && res.Message) || 'Failed', 'danger');
                }
              },
              () => { loading.dismiss(); this.toastService.create('Failed to apply adjustment', 'danger'); }
            );
          }
        }
      ]
    });
    await alert.present();
  }

  // Mirrors the badge logic in the template's col-status cell — kept in sync with it
  // so the Status filter always matches what the doctor actually sees on each row.
  rowStatus(row: PaymentRow): string {
    if (row.RowType === 'UngiveReversal') { return 'UngiveAfterDownload'; }
    if (row.RowType === 'EditReversal') { return 'InvoiceEditReversal'; }
    if (row.RowType === 'AwaitingInvoice') { return 'AwaitingInvoice'; }
    if (row.RowType === 'DirectSale') {
      if (row.IsConfirmed) { return 'Confirmed'; }
      if (row.PendingHandover) { return 'PendingHandover'; }
      if (row.IsPaymentCollected) { return 'PaymentRecorded'; }
      return 'PendingWithPa';
    }
    // RowType === 'Invoice'
    if (row.PendingAmendmentType) { return row.PendingAmendmentType === 'UngiveReversal' ? 'UngiveAfterDownload' : 'InvoiceEditReversal'; }
    if (row.IsConfirmed) { return 'Confirmed'; }
    if (row.PendingHandover) { return 'PendingHandover'; }
    return 'PendingWithPa';
  }

  applySearch(keepSelection: boolean = false) {
    const q = (this.searchQuery || '').toLowerCase().trim();
    let rows = q
      ? this.periodRows.filter(r => r.PatientName.toLowerCase().includes(q))
      : [...this.periodRows];
    if (this.typeFilters.length) {
      rows = rows.filter(r => this.typeFilters.indexOf(r.ChildType || '') >= 0);
    }
    if (this.selectedStatus !== 'all') {
      rows = rows.filter(r => this.rowStatus(r) === this.selectedStatus);
    }
    this.buildGrowthSummary(rows);
    if (this.growthFilters.length) {
      const gf = this.growthFilters;
      rows = rows.filter(r => (gf.indexOf('missing') >= 0 && this.growthMissingOf(r) > 0)
        || (gf.indexOf('notmeasured') >= 0 && this.growthNotMeasuredOf(r) > 0));
    }
    if (this.growthPaFilters.length) {
      const pf = this.growthPaFilters;
      rows = rows.filter(r => pf.indexOf(r.PaId) >= 0);
    }
    this.filteredRows = rows;
    if (keepSelection) {
      // Only keep ticks that are still on screen, so a hidden row is never confirmed by accident.
      const visible = new Set(rows.map(r => r.ScheduleId));
      const kept = new Set<number>();
      this.selectedIds.forEach(id => { if (visible.has(id)) { kept.add(id); } });
      this.selectedIds = kept;
      const keptSales = new Set<string>();
      this.selectedSaleBills.forEach(b => { if (rows.some(r => r.DirectSaleBillNo === b)) { keptSales.add(b); } });
      this.selectedSaleBills = keptSales;
    } else {
      this.selectedIds = new Set();
      this.selectedSaleBills = new Set();
    }
    this.buildCards();
  }

  // ── Growth flag helpers (Invoice rows only: other row types have no growth meaning) ──
  growthMissingOf(r: PaymentRow): number {
    return r.RowType === 'Invoice' ? (r.GrowthMissing || 0) : 0;
  }

  growthNotMeasuredOf(r: PaymentRow): number {
    return r.RowType === 'Invoice' ? (r.GrowthNotMeasured || 0) : 0;
  }

  growthMissingTip(r: PaymentRow): string {
    return r.GrowthMissingVaccines ? 'No weight, height or OFC recorded: ' + r.GrowthMissingVaccines : 'No growth recorded';
  }

  growthNotMeasuredTip(r: PaymentRow): string {
    const by = r.GrowthNotMeasuredBy ? ('Marked Not measured by ' + r.GrowthNotMeasuredBy) : 'Marked Not measured by the PA';
    return r.GrowthNotMeasuredAt ? by + ' · ' + formatInstant(r.GrowthNotMeasuredAt, 'd MMM, h:mm a') : by;
  }

  // Counts come from the rows on screen before the growth chips apply, so the chips stay stable.
  private buildGrowthSummary(rows: PaymentRow[]) {
    let missingRows = 0;
    let notMeasuredRows = 0;
    const byPa: { [id: number]: GrowthPaStat } = {};
    rows.forEach(r => {
      if (r.RowType !== 'Invoice') { return; }
      const m = this.growthMissingOf(r);
      const n = this.growthNotMeasuredOf(r);
      if (m > 0) { missingRows++; }
      if (n > 0) { notMeasuredRows++; }
      if (m + n === 0) { return; }
      const st = byPa[r.PaId] || (byPa[r.PaId] = { PaId: r.PaId, PaName: r.PaName, Missing: 0, NotMeasured: 0, Total: 0 });
      st.Missing += m;
      st.NotMeasured += n;
    });
    // Total doses per PA (flagged or not) so "x of n" is honest.
    rows.forEach(r => {
      if (r.RowType === 'Invoice' && byPa[r.PaId]) { byPa[r.PaId].Total += (r.GrowthTotal || 0); }
    });
    this.growthMissingRows = missingRows;
    this.growthNotMeasuredRows = notMeasuredRows;
    this.growthPaStats = Object.keys(byPa).map(k => byPa[+k])
      .sort((a, b) => ((b.Missing + b.NotMeasured) - (a.Missing + a.NotMeasured)) || a.PaName.localeCompare(b.PaName));
  }

  setGrowthFilter(f: 'missing' | 'notmeasured') {
    const i = this.growthFilters.indexOf(f);
    if (i >= 0) { this.growthFilters.splice(i, 1); } else { this.growthFilters.push(f); }
    this.applySearch(true);
  }

  setGrowthPaFilter(paId: number) {
    const i = this.growthPaFilters.indexOf(paId);
    if (i >= 0) { this.growthPaFilters.splice(i, 1); } else { this.growthPaFilters.push(paId); }
    this.applySearch(true);
  }

  // Bulk warning: selected invoices with no growth recorded or marked Not measured. Never blocks Confirm.
  growthWarnCount(rows: PaymentRow[]): number {
    return rows.filter(r => this.growthMissingOf(r) + this.growthNotMeasuredOf(r) > 0).length;
  }

  get selectedGrowthWarn(): number {
    return this.growthWarnCount(this.selectedInvoiceRows);
  }

  // Invoices issued with no visit fee (VISIT_FEE_BREAKDOWN_SPEC.md). Warning only, never blocks Confirm.
  noFeeCount(rows: PaymentRow[]): number {
    return rows.filter(r => r.RowType === 'Invoice' && r.NoVisitFee).length;
  }

  get selectedNoFee(): number {
    return this.noFeeCount(this.selectedInvoiceRows);
  }

  setCashView(v: 'pa' | 'all') {
    this.cashView = v;
  }

  // Cash held per PA comes from the server's cash-in-hand figure (the same one the PA sees),
  // not from adding up invoice rows, so the two screens cannot disagree.
  private holdsFor(paId: number): number {
    return this.outstanding
      .filter(o => o.PaId === paId && (!this.selectedClinicId || o.ClinicId === this.selectedClinicId))
      .reduce((sum, o) => sum + (o.PendingCash || 0), 0);
  }

  buildCards() {
    const byPa: { [id: number]: PaCard } = {};
    const card = (paId: number, name: string): PaCard => {
      if (!byPa[paId]) {
        byPa[paId] = { PaId: paId, PaName: this.paName(paId) || this.plainPaName(name) || ('PA ' + paId), Holds: this.holdsFor(paId),
          Handovers: [], Invoices: [], Deleted: [], Decisions: [], DirectSales: [], AwaitingInvoice: 0 };
      }
      return byPa[paId];
    };
    this.filteredRows.forEach(r => {
      if (!r.PaId) { return; }
      if (r.RowType === 'DirectSale') {
        if (!r.IsConfirmed) { card(r.PaId, r.PaName).DirectSales.push(r); }
      } else if (r.RowType === 'AwaitingInvoice') {
        card(r.PaId, r.PaName).AwaitingInvoice++;
      } else if (r.RowType === 'Invoice' && r.PatientDeleted) {
        card(r.PaId, r.PaName).Deleted.push(r);
      } else if (r.RowType !== 'Invoice' || r.PendingAmendmentType) {
        if (r.AmendmentId) { card(r.PaId, r.PaName).Decisions.push(r); }
      } else if (!r.IsConfirmed) {
        card(r.PaId, r.PaName).Invoices.push(r);
      }
    });
    this.pendingHandovers
      .filter(h => (!this.selectedPaId || h.PaId === this.selectedPaId) && (!this.selectedClinicId || h.ClinicId === this.selectedClinicId))
      .forEach(h => card(h.PaId, '').Handovers.push(h));
    if (!this.scopedView) {
      this.outstanding
        .filter(o => (!this.selectedPaId || o.PaId === this.selectedPaId) && this.holdsFor(o.PaId) > 0)
        .forEach(o => card(o.PaId, o.PaName));
    } else {
      // Narrowed by date/type: a PA's holds are the unconfirmed cash inside the narrowed set.
      Object.keys(byPa).forEach(k => {
        const c = byPa[Number(k)];
        c.Holds = c.Invoices.filter(r => r.PaymentMode === 'Cash').reduce((sum, r) => sum + (r.Amount || 0), 0);
      });
    }
    this.cards = Object.keys(byPa).map(k => byPa[Number(k)])
      .sort((a, b) => (b.Holds - a.Holds) || a.PaName.localeCompare(b.PaName));
  }

  cardSelected(c: PaCard): PaymentRow[] {
    return c.Invoices.filter(r => this.selectedIds.has(r.ScheduleId));
  }

  async confirmCardSelected(c: PaCard) {
    const rows = this.cardSelected(c);
    if (rows.length === 0) { return; }
    const total = rows.reduce((sum, r) => sum + (r.Amount || 0), 0);
    const alert = await this.alertController.create({
      header: `Confirm ${rows.length} invoice${rows.length > 1 ? 's' : ''}`,
      message: `Confirm ${rows.length} invoice${rows.length > 1 ? 's' : ''} from ${c.PaName}, PKR ${total.toLocaleString()}?`,
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: 'Confirm', handler: () => { this.doConfirm(rows); } }
      ]
    });
    await alert.present();
  }

  onSearch() {
    this.applySearch();
  }

  // Summary card getters
  get totalCollections(): number {
    return this.filteredRows.reduce((s, r) => s + (r.Amount || 0), 0);
  }

  get cashWithPA(): number {
    if (this.outstandingLoaded && !this.scopedView) {
      return this.outstanding
        .filter(o => (!this.selectedPaId || o.PaId === this.selectedPaId) && (!this.selectedClinicId || o.ClinicId === this.selectedClinicId))
        .reduce((sum, o) => sum + (o.PendingCash || 0), 0);
    }
    return this.filteredRows
      .filter(r => !r.IsConfirmed && r.PaymentMode === 'Cash')
      .reduce((s, r) => s + (r.Amount || 0), 0);
  }

  get onlinePayments(): number {
    return this.filteredRows
      .filter(r => r.PaymentMode === 'Online')
      .reduce((s, r) => s + (r.Amount || 0), 0);
  }

  get reconciledAmount(): number {
    return this.filteredRows
      .filter(r => r.IsConfirmed)
      .reduce((s, r) => s + (r.Amount || 0), 0);
  }

  // Checkbox / bulk
  isSelected(row: PaymentRow): boolean {
    return this.selectedIds.has(row.ScheduleId);
  }

  toggleRow(row: PaymentRow, checked: boolean) {
    if (checked) {
      this.selectedIds.add(row.ScheduleId);
    } else {
      this.selectedIds.delete(row.ScheduleId);
    }
    this.selectedIds = new Set(this.selectedIds);
  }

  private isBulkSelectable(r: PaymentRow): boolean {
    // Same rule as the row checkbox's [disabled]: never tick a confirmed, amendment-pending or ungive-pending row.
    return !r.IsConfirmed && r.RowType === 'Invoice' && !r.PendingAmendmentType && !r.PatientDeleted && !r.HasUngivePending;
  }

  // Direct sale the doctor can confirm: the PA has recorded the payment (same rule as its Confirm button).
  isSaleSelectable(r: PaymentRow): boolean {
    return r.RowType === 'DirectSale' && !r.IsConfirmed && !!r.IsPaymentCollected && !!r.DirectSaleBillNo;
  }

  isSaleSelected(row: PaymentRow): boolean {
    return !!row.DirectSaleBillNo && this.selectedSaleBills.has(row.DirectSaleBillNo);
  }

  toggleSale(row: PaymentRow, checked: boolean) {
    if (!row.DirectSaleBillNo) { return; }
    if (checked) { this.selectedSaleBills.add(row.DirectSaleBillNo); } else { this.selectedSaleBills.delete(row.DirectSaleBillNo); }
    this.selectedSaleBills = new Set(this.selectedSaleBills);
  }

  // Invoice rows only: ScheduleId is not unique across row types.
  get selectedInvoiceRows(): PaymentRow[] {
    return this.filteredRows.filter(r => r.RowType === 'Invoice' && this.selectedIds.has(r.ScheduleId));
  }

  get selectedSaleRows(): PaymentRow[] {
    return this.filteredRows.filter(r => this.isSaleSelectable(r) && this.isSaleSelected(r));
  }

  // Three group boxes in the bulk bar. Each ticks only its own group of rows that can still be acted on.
  get salesSelectable(): PaymentRow[] { return this.filteredRows.filter(r => this.isSaleSelectable(r)); }
  get othersSelectable(): PaymentRow[] { return this.filteredRows.filter(r => this.isBulkSelectable(r)); }
  get salesSelectedCount(): number { return this.selectedSaleRows.length; }
  get othersSelectedCount(): number { return this.selectedInvoiceRows.length; }

  get allSalesChecked(): boolean {
    const rows = this.salesSelectable;
    return rows.length > 0 && rows.every(r => this.isSaleSelected(r));
  }

  get allOthersChecked(): boolean {
    const rows = this.othersSelectable;
    return rows.length > 0 && rows.every(r => this.selectedIds.has(r.ScheduleId));
  }

  toggleAllSales(checked: boolean) {
    this.salesSelectable.forEach(r => { if (checked) { this.selectedSaleBills.add(r.DirectSaleBillNo!); } else { this.selectedSaleBills.delete(r.DirectSaleBillNo!); } });
    this.selectedSaleBills = new Set(this.selectedSaleBills);
  }

  toggleAllOthers(checked: boolean) {
    this.othersSelectable.forEach(r => { if (checked) { this.selectedIds.add(r.ScheduleId); } else { this.selectedIds.delete(r.ScheduleId); } });
    this.selectedIds = new Set(this.selectedIds);
  }

  get selectedCount(): number {
    return this.selectedInvoiceRows.length + this.selectedSaleRows.length;
  }

  get selectedTotal(): number {
    return this.selectedInvoiceRows.concat(this.selectedSaleRows)
      .reduce((s, r) => s + (r.Amount || 0), 0);
  }

  // Single row confirm
  async confirmPayment(row: PaymentRow) {
    if (row.PaymentMode === 'Online' && this.proofOf(row)) { this.openBox(row); return; }
    const alert = await this.alertController.create({
      header: 'Confirm Payment Receipt',
      message: `Have you received PKR ${row.Amount.toLocaleString()} (${row.PaymentMode}) from ${row.PaName} for ${row.PatientName} — ${row.Vaccines}?`,
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Confirm Receipt',
          cssClass: 'alert-btn-confirm',
          handler: () => {
            this.doConfirm([row]);
          }
        }
      ]
    });
    await alert.present();
  }

  // Invoice of a deleted patient: one plain confirm, no typed reason ("patient deleted" is the reason).
  async cancelDeletedPatientPayment(row: PaymentRow) {
    const alert = await this.alertController.create({
      header: 'Cancel payment',
      message: `Cancel PKR ${row.Amount.toLocaleString()} (${row.PaymentMode || 'no mode'}) from ${row.PaName}? The patient was deleted, so ${row.PaName} will no longer owe this money.`,
      buttons: [
        { text: 'Keep', role: 'cancel' },
        {
          text: 'Cancel payment',
          cssClass: 'alert-btn-danger',
          handler: async () => {
            const loading = await this.loadingController.create({ message: 'Cancelling...' });
            await loading.present();
            this.paService.cancelDeletedPatientPayment(row.InvoiceSubmissionId || row.ScheduleId, this.doctorId!).subscribe(
              res => {
                loading.dismiss();
                if (res && res.IsSuccess) {
                  this.toastService.create('Payment cancelled', 'success');
                  this.load();
                } else {
                  this.toastService.create((res && res.Message) || 'Could not cancel', 'danger');
                }
              },
              () => {
                loading.dismiss();
                this.toastService.create('Could not cancel', 'danger');
              }
            );
          }
        }
      ]
    });
    await alert.present();
  }

  // Direct-sale row confirm
  async confirmDirectSale(row: PaymentRow) {
    if (row.PaymentMode === 'Online' && this.proofOf(row)) { this.openBox(row); return; }
    const alert = await this.alertController.create({
      header: 'Confirm Payment Receipt',
      message: `Have you received PKR ${row.Amount.toLocaleString()} (${row.PaymentMode}) from ${row.PaName} for direct sale ${row.DirectSaleBillNo}?`,
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Confirm Receipt',
          cssClass: 'alert-btn-confirm',
          handler: async () => {
            const loading = await this.loadingController.create({ message: 'Confirming...' });
            await loading.present();
            this.stockService.confirmDirectSale(row.DirectSaleBillNo!, this.doctorId!, this.callerUserId, this.securityStamp).subscribe(
              res => {
                loading.dismiss();
                if (res && res.IsSuccess) {
                  row.IsConfirmed = true;
                  row.ConfirmedAt = nowInstant().toISOString(); // time-ok
                  this.toastService.create('Payment confirmed', 'success');
                } else {
                  this.toastService.create((res && res.Message) || 'Failed to confirm', 'danger');
                }
              },
              () => {
                loading.dismiss();
                this.toastService.create('Failed to confirm', 'danger');
              }
            );
          }
        }
      ]
    });
    await alert.present();
  }

  // Bulk confirm
  async bulkConfirm() {
    if (this.selectedCount === 0) { return; }
    const alert = await this.alertController.create({
      header: `Confirm ${this.selectedCount} Payment${this.selectedCount > 1 ? 's' : ''}`,
      message: `Mark ${this.selectedCount} selected payment${this.selectedCount > 1 ? 's' : ''} totaling PKR ${this.selectedTotal.toLocaleString()} as received?`,
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Confirm All',
          cssClass: 'alert-btn-confirm',
          handler: () => {
            this.doConfirm(this.selectedInvoiceRows.concat(this.selectedSaleRows));
          }
        }
      ]
    });
    await alert.present();
  }

  private async doConfirm(rows: PaymentRow[]) {
    const loading = await this.loadingController.create({ message: 'Confirming...' });
    await loading.present();
    let done = 0;
    let failed = 0;
    const total = rows.length;
    const confirmNext = (index: number) => {
      if (index >= total) {
        loading.dismiss();
        if (failed === 0) {
          this.toastService.create(`${done} payment${done > 1 ? 's' : ''} confirmed`, 'success');
        } else {
          this.toastService.create(`${done} confirmed, ${failed} failed`, 'warning');
        }
        this.selectedIds = new Set();
        this.selectedSaleBills = new Set();
        this.load();
        return;
      }
      const row = rows[index];
      // Direct sales confirm by bill number, invoices by submission id (same calls the single-row buttons use).
      const call = row.RowType === 'DirectSale'
        ? this.stockService.confirmDirectSale(row.DirectSaleBillNo!, this.doctorId!, this.callerUserId, this.securityStamp)
        : this.paService.confirmInvoice(row.InvoiceSubmissionId || row.ScheduleId, this.doctorId!, this.callerUserId, this.securityStamp);
      call.subscribe(
        res => {
          if (res && res.IsSuccess) {
            done++;
            row.IsConfirmed = true;
            row.ConfirmedAt = nowInstant().toISOString(); // time-ok
          } else {
            failed++;
          }
          confirmNext(index + 1);
        },
        () => { failed++; confirmNext(index + 1); }
      );
    };
    confirmNext(0);
  }

  // Select / approve several record-only rows at once (e.g. a PA's batch of past entries for one child)
  isRecordSelectable(r: PaymentRow): boolean {
    return r.RowType === 'AwaitingInvoice' && !!r.IsRecordOnly && !r.RecordApproved && !!r.AssignmentId && !r.PatientDeleted;
  }

  get recordSelectableRows(): PaymentRow[] {
    return this.filteredRows.filter(r => this.isRecordSelectable(r));
  }

  get selectedRecordRows(): PaymentRow[] {
    return this.recordSelectableRows.filter(r => this.selectedRecordIds.has(r.AssignmentId!));
  }

  get allRecordsChecked(): boolean {
    const rows = this.recordSelectableRows;
    return rows.length > 0 && rows.every(r => this.selectedRecordIds.has(r.AssignmentId!));
  }

  isRecordSelected(row: PaymentRow): boolean {
    return !!row.AssignmentId && this.selectedRecordIds.has(row.AssignmentId);
  }

  toggleRecord(row: PaymentRow, checked: boolean) {
    if (!row.AssignmentId) { return; }
    if (checked) { this.selectedRecordIds.add(row.AssignmentId); } else { this.selectedRecordIds.delete(row.AssignmentId); }
    this.selectedRecordIds = new Set(this.selectedRecordIds);
  }

  toggleAllRecords(checked: boolean) {
    this.selectedRecordIds = new Set();
    if (checked) { this.recordSelectableRows.forEach(r => this.selectedRecordIds.add(r.AssignmentId!)); }
  }

  async bulkApproveRecords() {
    const rows = this.selectedRecordRows;
    if (rows.length === 0) { return; }
    const names = rows.map(r => r.PatientName).filter((n, i, a) => a.indexOf(n) === i).join(', ');
    const alert = await this.alertController.create({
      header: 'Approve ' + rows.length + ' past record' + (rows.length > 1 ? 's' : '') + '?',
      message: 'These entries have no invoice, brand or fee, so there is no money to collect. Patient: ' + names +
        '.<br><br>The server re-checks each one; any that gained money since this page loaded is skipped.',
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Approve',
          cssClass: 'alert-btn-confirm',
          handler: async () => {
            const loading = await this.loadingController.create({ message: 'Approving...' });
            await loading.present();
            let done = 0;
            let failed = 0;
            const next = (i: number) => {
              if (i >= rows.length) {
                loading.dismiss();
                this.selectedRecordIds = new Set();
                this.toastService.create(failed === 0 ? done + ' record' + (done > 1 ? 's' : '') + ' approved'
                  : done + ' approved, ' + failed + ' skipped (now have money, refresh)', failed === 0 ? 'success' : 'warning');
                this.load();
                return;
              }
              this.paService.approveRecord(rows[i].AssignmentId!, this.callerUserId, this.securityStamp).subscribe(
                res => { if (res && res.IsSuccess) { done++; } else { failed++; } next(i + 1); },
                () => { failed++; next(i + 1); }
              );
            };
            next(0);
          }
        }
      ]
    });
    await alert.present();
  }

  // Approve a record-only (no money) PA entry. The server re-checks every dose from the DB.
  async approveRecord(row: PaymentRow) {
    if (!row.AssignmentId) { return; }
    const doses = (row.RecordDoses || []).map(d => d.Name + (d.GivenDate ? ' (' + d.GivenDate + ')' : '')).join(', ');
    const pa = (row.PaName || 'The PA').replace(/^.*\(|\)$/g, '');
    const alert = await this.alertController.create({
      header: 'Approve past record?',
      message: 'This converts a paper record to the digital record. No invoice, brand or fee exists on these doses, so there is no money to collect.<br><br>' +
        '<b>Patient:</b> ' + row.PatientName + '<br><b>Entered by:</b> ' + pa + '<br><b>Doses:</b> ' + doses +
        '<br><br>' + pa + ' keeps credit for giving them. If a fee or invoice is added later, this approval is cancelled and ' + pa + ' becomes responsible for the money.',
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Approve',
          cssClass: 'alert-btn-confirm',
          handler: () => {
            this.paService.approveRecord(row.AssignmentId!, this.callerUserId, this.securityStamp).subscribe(
              res => {
                if (res && res.IsSuccess) {
                  this.toastService.create('Record approved', 'success');
                } else {
                  this.toastService.create((res && res.Message) || 'Could not approve', 'warning');
                }
                this.load();
              },
              () => { this.toastService.create('Could not approve', 'warning'); }
            );
          }
        }
      ]
    });
    await alert.present();
  }

  async approveAmendment(row: PaymentRow) {
    const isUngive = row.RowType === 'UngiveReversal' || row.PendingAmendmentType === 'UngiveReversal';
    const alert = await this.alertController.create({
      header: isUngive ? 'Approve Ungive' : 'Approve Invoice Edit',
      message: isUngive
        ? `Approve ungive for ${row.PatientName}? PA payable will drop to PKR 0 for this invoice.`
        : `Approve this edit for ${row.PatientName}? PA payable will change from PKR ${(row.OldAmount || 0).toLocaleString()} to PKR ${(row.NewAmount || row.Amount || 0).toLocaleString()}.`,
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Approve',
          cssClass: 'alert-btn-confirm',
          handler: () => {
            this.paService.approveAmendment(row.AmendmentId!, this.doctorId!).subscribe(
              res => {
                if (res && res.IsSuccess) {
                  this.toastService.create('Amendment approved', 'success');
                  this.load();
                } else {
                  this.toastService.create((res && res.Message) || 'Approve failed', 'danger');
                }
              },
              () => this.toastService.create('Approve failed', 'danger')
            );
          }
        }
      ]
    });
    await alert.present();
  }

  async rejectAmendment(row: PaymentRow) {
    const isUngive = row.RowType === 'UngiveReversal' || row.PendingAmendmentType === 'UngiveReversal';
    const alert = await this.alertController.create({
      header: 'Reject — PA Still Owes',
      message: isUngive
        ? `Reject ungive for ${row.PatientName}? PA will still owe PKR ${(row.OldAmount || row.Amount).toLocaleString()}.`
        : `Reject this edit for ${row.PatientName}? PA still owes original amount PKR ${(row.OldAmount || row.Amount).toLocaleString()}.`,
      inputs: [{ name: 'notes', type: 'text', placeholder: 'Optional notes...' }],
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Reject',
          cssClass: 'alert-btn-danger',
          handler: (data) => {
            this.paService.rejectAmendment(row.AmendmentId!, this.doctorId!, (data && data.notes) || '').subscribe(
              res => {
                if (res && res.IsSuccess) {
                  this.toastService.create('Amendment rejected - PA still owes full amount', 'warning');
                  this.load();
                } else {
                  this.toastService.create((res && res.Message) || 'Reject failed', 'danger');
                }
              },
              () => this.toastService.create('Reject failed', 'danger')
            );
          }
        }
      ]
    });
    await alert.present();
  }

  // ---- Activity log drawer (the Date cell opens the assignment's full timestamped history)
  log: { row: PaymentRow; entries: any[] | null; filter: string } | null = null;
  readonly logKinds = [
    { key: 'all', label: 'All' },
    { key: 'assign', label: 'Assignment' },
    { key: 'given', label: 'Vaccine' },
    { key: 'invoice', label: 'Invoice' },
    { key: 'pay', label: 'Payment' },
    { key: 'hand', label: 'Handover' },
  ];

  openLog(row: PaymentRow) {
    if (!row.AssignmentId) { return; }
    const cur = { row, entries: null as any[] | null, filter: 'all' };
    this.log = cur;
    this.paService.getAssignmentHistory(row.AssignmentId).subscribe(
      res => { cur.entries = (res && res.IsSuccess) ? (res.ResponseData || []) : []; },
      () => { cur.entries = []; }
    );
  }

  closeLog() { this.log = null; }

  private logKind(e: any): string {
    switch (e.Action) {
      case 'Given': case 'Ungiven': case 'MarkedDone': return 'given';
      case 'Invoiced': case 'Confirmed': case 'InvoiceDownloaded': return 'invoice';
      case 'PaymentRecorded': case 'PaymentVerified': return 'pay';
      case 'HandedOver': return 'hand';
      default: return 'assign';
    }
  }

  visibleEntries(): any[] {
    if (!this.log || !this.log.entries) { return []; }
    const f = this.log.filter;
    return f === 'all' ? this.log.entries : this.log.entries.filter(e => this.logKind(e) === f);
  }

  dayLabel(at: string): string { return formatInstant(at, 'EEE d MMM yyyy'); }
  timeLabel(at: string): string { return formatInstant(at, 'h:mm a'); }

  actorLabel(e: any): string {
    if (e.ActorName) { return e.ActorName + (e.Actor === 'PA' ? ' (PA)' : e.Actor === 'MANAGER' ? ' (Manager)' : e.Actor === 'DOCTOR' ? ' (Doctor)' : ''); }
    if (e.Actor === 'PARENT') { return 'Parent'; }
    if (e.Actor === 'DOCTOR') { return 'Doctor'; }
    if (e.Actor === 'MANAGER') { return 'Manager'; }
    if (e.Actor === 'PA') { return 'PA'; }
    return '';
  }

  // Row.Date is a calendar day; the *At stamps are UTC instants.
  formatDate(dateStr: string): string { return formatDay(dateStr, 'dd/MM/yy'); }

  formatDateTime(dateStr: string): string {
    const t = formatInstant(dateStr, 'dd MMM yyyy h:mm a');
    return t ? t + ' PKT' : '';
  }
}
