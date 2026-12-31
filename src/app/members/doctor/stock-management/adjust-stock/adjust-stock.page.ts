import { Component } from '@angular/core';
import { AlertController, LoadingController } from '@ionic/angular';
import { Storage } from '@ionic/storage';
import { StockService } from 'src/app/services/stock.service';
import { BrandService } from 'src/app/services/brand.service';
import { ToastService } from 'src/app/shared/toast.service';
import { RequestIds } from 'src/app/shared/request-ids';
import { environment } from 'src/environments/environment';
import { diffDays as diffDaysBetween, formatDay, parseDay, today as todayDay } from 'src/app/shared/time';

interface AdjustmentRow {
  uid: number;   // stays with the row while it is on the form (see RequestIds)
  adjustType: string;
  brandId: number;
  brandSearch: string;
  batchLot: string;
  expiryDate: string;
  availableQty: number;
  qty: number;
  reason: string;
  price: number;
  batches: any[];
}

@Component({
  selector: 'app-adjust-stock',
  templateUrl: './adjust-stock.page.html',
  styleUrls: ['./adjust-stock.page.scss'],
})
export class AdjustStockPage {
  doctorId: number = 0;
  clinicId: number = 0;
  clinics: any[] = [];

  // Caller identity for StockActionGuard (server-side permission enforcement on
  // AdjustStockController). Undefined for a Doctor caller — the guard allows that with no
  // flag check. See project_give_ungive_permission_enforcement for the source pattern.
  usertype: string = '';
  paId: number = null;
  managerId: number = null;
  callerUserId: number = null;
  securityStamp: string = null;

  private get caller() {
    return {
      paId: this.paId || undefined,
      managerId: this.managerId || undefined,
      callerUserId: this.callerUserId || undefined,
      securityStamp: this.securityStamp || undefined,
    };
  }

  // Shared date across all rows
  adjustDate: string = '';

  // Form rows — one per brand
  rows: AdjustmentRow[] = [];

  // Brand picker modal — operates on the row at activeRowIndex
  activeRowIndex: number = -1;
  brands: any[] = [];
  brandModalOpen: boolean = false;
  brandModalSearch: string = '';

  // Batch picker modal — operates on the row at activeRowIndex
  batchModalOpen: boolean = false;

  get filteredBrandModal(): any[] {
    const q = (this.brandModalSearch || '').toLowerCase();
    if (!q) return this.brands;
    return this.brands.filter((b: any) =>
      (b.VaccineName || '').toLowerCase().indexOf(q) >= 0 ||
      (b.BrandName || '').toLowerCase().indexOf(q) >= 0
    );
  }

  // History
  history: any[] = [];
  historySearch: string = '';

  get filteredHistory(): any[] {
    const q = (this.historySearch || '').toLowerCase();
    if (!q) return this.history;
    return this.history.filter((h: any) =>
      (h.BrandName || '').toLowerCase().indexOf(q) >= 0 ||
      (h.VaccineName || '').toLowerCase().indexOf(q) >= 0 ||
      (h.Reason || '').toLowerCase().indexOf(q) >= 0
    );
  }

  private lastRowUid = 0;
  private requestIds = new RequestIds();

  constructor(
    private stockService: StockService,
    private brandService: BrandService,
    private loadingController: LoadingController,
    private alertController: AlertController,
    private storage: Storage,
    private toastService: ToastService,
  ) {}

  async ionViewWillEnter() {
    this.doctorId = await this.storage.get(environment.DOCTOR_Id);
    const clinic = await this.storage.get(environment.ON_CLINIC);
    this.clinicId = clinic ? clinic.Id : 0;
    const allClinics = await this.storage.get(environment.CLINICS);
    this.clinics = allClinics || (clinic ? [clinic] : []);

    const user = await this.storage.get(environment.USER);
    if (user) {
      this.usertype = user.UserType;
      if (user.UserType === 'PA') { this.paId = Number(user.PAId) || null; }
      if (user.UserType === 'MANAGER') { this.managerId = Number(user.ManagerId) || null; }
      if (user.UserType === 'PA' || user.UserType === 'MANAGER') {
        this.callerUserId = user.Id ? Number(user.Id) : null;
        this.securityStamp = await this.storage.get(environment.SECURITY_STAMP);
      }
    }

    this.setTodayDate();
    this.rows = [this.newRow()];

    this.loadBrands();
    this.loadHistory();
  }

  setTodayDate() {
    this.adjustDate = todayDay();
  }

  newRow(): AdjustmentRow {
    return {
      uid: ++this.lastRowUid,
      adjustType: 'Increase',
      brandId: null,
      brandSearch: '',
      batchLot: '',
      expiryDate: '',
      availableQty: 0,
      qty: null,
      reason: '',
      price: null,
      batches: [],
    };
  }

  addRow() {
    this.rows.push(this.newRow());
  }

  removeRow(index: number) {
    this.rows.splice(index, 1);
    if (this.rows.length === 0) {
      this.rows.push(this.newRow());
    }
  }

  onClinicChange() {
    this.rows = [this.newRow()];
    this.loadBrands();
    this.loadHistory();
  }

  loadBrands() {
    this.brandService.getBrandAmount(this.doctorId, this.clinicId).subscribe(
      (res: any) => {
        if (res.IsSuccess) {
          this.brands = res.ResponseData || [];
        }
      },
      () => {}
    );
  }

  loadHistory() {
    this.stockService.getAdjustments(this.doctorId, this.clinicId).subscribe(
      (res: any) => {
        if (res.IsSuccess) {
          this.history = res.ResponseData || [];
        }
      },
      () => {}
    );
  }

  // Brand modal
  openBrandModal(index: number) {
    this.activeRowIndex = index;
    this.brandModalSearch = '';
    this.brandModalOpen = true;
  }

  closeBrandModal() {
    this.brandModalOpen = false;
    this.activeRowIndex = -1;
  }

  selectBrandModal(b: any) {
    const row = this.rows[this.activeRowIndex];
    if (!row) return;
    row.brandId = b.BrandId;
    row.brandSearch = b.BrandName;
    row.batchLot = '';
    row.expiryDate = '';
    row.availableQty = 0;
    this.brandModalOpen = false;
    this.loadBatchesForRow(this.activeRowIndex);
    this.activeRowIndex = -1;
  }

  clearBrand(row: AdjustmentRow) {
    row.brandId = null;
    row.brandSearch = '';
    row.batchLot = '';
    row.expiryDate = '';
    row.availableQty = 0;
    row.batches = [];
  }

  loadBatchesForRow(index: number) {
    const row = this.rows[index];
    if (!row || !row.brandId) return;
    this.stockService.getBatchLotsByBrand(row.brandId, this.clinicId).subscribe(
      (res: any) => {
        if (res.IsSuccess) {
          row.batches = res.ResponseData || [];
          if (row.batches.length > 0) {
            // FEFO — first result is oldest expiry (API returns ordered by expiry asc)
            const first = row.batches[0];
            row.batchLot = first.BatchLot || '';
            row.expiryDate = first.Expiry ? this.formatDateInput(first.Expiry) : '';
            row.availableQty = first.Quantity || 0;
            if (row.adjustType === 'Increase') {
              row.price = first.StockAmount || null;
            }
          } else {
            row.batchLot = '';
            row.expiryDate = '';
            row.availableQty = 0;
          }
        }
      },
      () => {}
    );
  }

  // Batch popup
  openBatchModal(index: number) {
    const row = this.rows[index];
    if (!row || !row.brandId) return;
    this.activeRowIndex = index;
    this.batchModalOpen = true;
  }

  closeBatchModal() {
    this.batchModalOpen = false;
    this.activeRowIndex = -1;
  }

  selectBatch(batch: any) {
    const row = this.rows[this.activeRowIndex];
    if (!row) return;
    row.batchLot = batch.BatchLot || '';
    row.expiryDate = batch.Expiry ? this.formatDateInput(batch.Expiry) : '';
    row.availableQty = batch.Quantity || 0;
    if (row.adjustType === 'Increase') {
      row.price = batch.StockAmount || null;
    }
    this.batchModalOpen = false;
    this.activeRowIndex = -1;
  }

  formatDateInput(d: string): string {
    if (!d) return '';
    return parseDay(d) || '';
  }

  setType(row: AdjustmentRow, t: string) {
    row.adjustType = t;
    if (t === 'Loss') {
      row.price = null;
    }
  }

  get activeBatches(): any[] {
    const row = this.rows[this.activeRowIndex];
    return row ? row.batches : [];
  }

  get activeBatchLot(): string {
    const row = this.rows[this.activeRowIndex];
    return row ? row.batchLot : '';
  }

  async save() {
    if (this.rows.length === 0) {
      this.toastService.create('Add at least one brand', 'danger');
      return;
    }
    if (!this.adjustDate) {
      this.toastService.create('Date is required', 'danger');
      return;
    }

    for (let i = 0; i < this.rows.length; i++) {
      const row = this.rows[i];
      const rowLabel = 'Row ' + (i + 1);
      if (!row.brandId) {
        this.toastService.create(rowLabel + ': Select a brand', 'danger');
        return;
      }
      if (!row.batchLot || row.batchLot.trim() === '') {
        this.toastService.create(rowLabel + ': Batch is required', 'danger');
        return;
      }
      if (!row.qty || row.qty <= 0) {
        this.toastService.create(rowLabel + ': Quantity must be greater than 0', 'danger');
        return;
      }
      if (!row.reason || row.reason.trim() === '') {
        this.toastService.create(rowLabel + ': Reason is required', 'danger');
        return;
      }
      if (row.adjustType === 'Increase' && (!row.price || row.price <= 0)) {
        this.toastService.create(rowLabel + ': Price per unit is required for Increase', 'danger');
        return;
      }
    }

    let loading = await this.loadingController.create({ message: 'Saving...' });
    await loading.present();

    let successCount = 0;
    let failedRows: string[] = [];

    for (let i = 0; i < this.rows.length; i++) {
      const row = this.rows[i];
      const payload: any = {
        DoctorId: this.doctorId,
        ClinicId: this.clinicId,
        BrandId: row.brandId,
        Quantity: row.qty,
        Type: row.adjustType,
        Reason: row.reason,
        Price: row.adjustType === 'Increase' ? (row.price || 0) : 0,
        BatchLot: row.batchLot,
        ExpiryDate: row.expiryDate ? row.expiryDate : null,
        Date: this.adjustDate,
        ClearUnbatchedBacklog: row.adjustType === 'Increase' ? null : undefined,
        PaId: this.paId || undefined,
        ManagerId: this.managerId || undefined,
        CallerUserId: this.callerUserId || undefined,
        SecurityStamp: this.securityStamp || undefined
      };
      // Taken before the backlog answer is added, so the answered retry below is the same request. The ids stay
      // until every row is saved: after "2 saved, failed: X" pressing Save again does not repeat the saved rows.
      payload.ClientRequestId = this.requestIds.idFor(payload, row.uid);

      try {
        const res: any = await this.stockService.createAdjustment(payload).toPromise();
        if (res.IsSuccess) {
          successCount++;
        } else if (row.adjustType === 'Increase' && this.isUnbatchedBacklogRejection(res.Message)) {
          // v2 (§unbatched backlog): the backend asks whether to clear the brand's outstanding
          // unbatched-give backlog with this purchase. Dismiss the shared loading indicator while
          // the operator answers, then resubmit this exact row with the flag explicitly set
          // (true/false — never left null, since null means "not answered yet" and would just
          // re-trigger the same prompt).
          loading.dismiss();
          const clearBacklog = await this.confirmClearUnbatchedBacklog(res.Message);
          loading = await this.loadingController.create({ message: 'Saving...' });
          await loading.present();
          payload.ClearUnbatchedBacklog = clearBacklog;
          const retryRes: any = await this.stockService.createAdjustment(payload).toPromise();
          if (retryRes.IsSuccess) {
            successCount++;
          } else {
            failedRows.push(row.brandSearch || ('Row ' + (i + 1)));
          }
        } else {
          failedRows.push(row.brandSearch || ('Row ' + (i + 1)));
        }
      } catch {
        failedRows.push(row.brandSearch || ('Row ' + (i + 1)));
      }
    }

    loading.dismiss();

    if (failedRows.length === 0) {
      this.toastService.create(successCount + ' adjustment(s) saved', 'success');
      this.resetForm();
    } else if (successCount === 0) {
      this.toastService.create('Failed to save adjustments: ' + failedRows.join(', '), 'danger');
    } else {
      this.toastService.create(successCount + ' saved, failed: ' + failedRows.join(', '), 'danger');
    }

    this.loadHistory();
  }

  // v2 (§unbatched backlog): Increase-only — the backend rejects a purchase when the brand has an
  // outstanding unbatched-give backlog and ClearUnbatchedBacklog hasn't been answered yet. Match on
  // the message containing "recorded as given with no batch" since N is dynamic.
  private isUnbatchedBacklogRejection(message: string): boolean {
    return !!message && message.indexOf('recorded as given with no batch') !== -1;
  }

  private async confirmClearUnbatchedBacklog(message: string): Promise<boolean> {
    return new Promise(async resolve => {
      const alert = await this.alertController.create({
        header: 'Unbatched Backlog Found',
        message: message,
        backdropDismiss: false,
        buttons: [
          { text: 'Skip — just add the stock', handler: () => resolve(false) },
          { text: 'Clear backlog with this purchase', handler: () => resolve(true) }
        ]
      });
      await alert.present();
    });
  }

  async confirmDelete(id: number) {
    const alert = await this.alertController.create({
      header: 'Delete Adjustment',
      message: 'This will reverse the stock change. Are you sure?',
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Delete',
          role: 'destructive',
          handler: () => { this.deleteAdjustment(id); }
        }
      ]
    });
    await alert.present();
  }

  deleteAdjustment(id: number) {
    this.stockService.deleteAdjustment(id, this.caller).subscribe(
      (res: any) => {
        if (res.IsSuccess) {
          this.toastService.create('Adjustment deleted', 'success');
          this.loadHistory();
        } else {
          this.toastService.create(res.Message || 'Failed to delete', 'danger');
        }
      },
      () => {
        this.toastService.create('Failed to delete adjustment', 'danger');
      }
    );
  }

  resetForm() {
    this.requestIds.clear();
    this.rows = [this.newRow()];
    this.setTodayDate();
  }

  formatDate(d: string): string {
    if (!d) return '—';
    return formatDay(d, 'd MMM yyyy');
  }

  isExpired(expiryStr: string): boolean {
    if (!expiryStr) return false;
    return parseDay(expiryStr) < todayDay();
  }

  isExpiringSoon(expiryStr: string): boolean {
    if (!expiryStr) return false;
    const left = diffDaysBetween(parseDay(expiryStr), todayDay());
    return left <= 90 && left >= 0;
  }
}
