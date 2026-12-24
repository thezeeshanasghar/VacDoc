import { Component } from '@angular/core';
import { AlertController, LoadingController } from '@ionic/angular';
import { Storage } from '@ionic/storage';
import { StockService } from 'src/app/services/stock.service';
import { ToastService } from 'src/app/shared/toast.service';
import { environment } from 'src/environments/environment';
import { AuthSession } from 'src/app/services/auth-session';
import { formatDay, parseDay, today as todayDay } from 'src/app/shared/time';

@Component({
  selector: 'app-stock-overview',
  templateUrl: './stock-overview.page.html',
  styleUrls: ['./stock-overview.page.scss'],
})
export class StockOverviewPage {
  brands: any[] = [];
  filteredBrands: any[] = [];
  searchTerm: string = '';
  expandedBrands: { [brandId: number]: boolean } = {};
  doctorId: number = 0;
  clinicId: number = 0;
  clinics: any[] = [];
  isDoctor = true;   // reconcile is doctor-only (§7); integrity check is read-only for anyone
  canPin = false;    // "Use first" pin: doctor login only (BATCH_USE_FIRST_SPEC)
  pinBusy = false;

  constructor(
    private stockService: StockService,
    private loadingController: LoadingController,
    private storage: Storage,
    private toastService: ToastService,
    private alertController: AlertController,
  ) {}

  async ionViewWillEnter() {
    this.doctorId = await this.storage.get(environment.DOCTOR_Id);
    const user = await this.storage.get(environment.USER);
    this.isDoctor = !(user && user.UserType === 'PA');
    this.canPin = !!(user && user.UserType === 'DOCTOR');
    const clinic = await this.storage.get(environment.ON_CLINIC);
    this.clinicId = clinic ? clinic.Id : 0;
    const allClinics = await this.storage.get(environment.CLINICS);
    this.clinics = allClinics || (clinic ? [clinic] : []);
    this.loadOverview();
  }

  // v2 §7 — audit the counters against the ledger, then offer to reconcile (doctor only).
  async checkIntegrity() {
    const loading = await this.loadingController.create({ message: 'Checking stock integrity...' });
    await loading.present();
    this.stockService.checkIntegrity(this.clinicId).subscribe(
      async (res: any) => {
        loading.dismiss();
        if (!res || !res.IsSuccess) {
          this.toastService.create((res && res.Message) || 'Integrity check failed', 'danger');
          return;
        }
        if (res.IsClean) {
          this.toastService.create('Stock is clean — counters match the ledger.', 'success');
          return;
        }
        // Build a short summary of the drift.
        const lines = (res.Mismatches || []).slice(0, 12).map((m: any) =>
          `${m.BrandName}: shows ${m.CounterCount}, ledger ${m.LedgerBalance} (drift ${m.Drift})`
        );
        const more = res.MismatchCount > 12 ? `\n…and ${res.MismatchCount - 12} more.` : '';
        const buttons: any[] = [{ text: 'Close', role: 'cancel' }];
        if (this.isDoctor) {
          buttons.push({
            text: 'Reconcile to ledger',
            handler: () => this.reconcile()
          });
        }
        const alert = await this.alertController.create({
          header: `${res.MismatchCount} item(s) drifted`,
          message: lines.join('\n') + more +
            (this.isDoctor ? '\n\nReconcile rewrites the shown counts from the ledger (no stock is invented).'
                           : '\n\nAsk a doctor to reconcile.'),
          buttons
        });
        await alert.present();
      },
      () => {
        loading.dismiss();
        this.toastService.create('Integrity check failed', 'danger');
      }
    );
  }

  private async reconcile() {
    const loading = await this.loadingController.create({ message: 'Reconciling to ledger...' });
    await loading.present();
    this.stockService.reconcileStock(this.clinicId).subscribe(
      (res: any) => {
        loading.dismiss();
        if (res && res.IsSuccess) {
          this.toastService.create(res.Message || 'Reconciled.', 'success');
          this.loadOverview();
        } else {
          this.toastService.create((res && res.Message) || 'Reconcile failed', 'danger');
        }
      },
      () => {
        loading.dismiss();
        this.toastService.create('Reconcile failed', 'danger');
      }
    );
  }

  // The pin only matters where another open lot of the brand shares this lot's expiry day.
  // "Use first" is offered on every open, unexpired batch of a brand that has 2+ open batches
  // (BATCH_USE_FIRST_SPEC v2: a pin beats an earlier expiry). A pinned batch always shows its
  // toggle so it can be removed.
  hasOtherBatch(brand: any, batch: any): boolean {
    if (!batch || batch.Quantity <= 0) { return false; }
    if (batch.UseFirst) { return true; }
    if (batch.Expiry && this.isExpired(batch.Expiry)) { return false; }
    return (brand.Batches || []).some((b: any) => b !== batch && b.Quantity > 0);
  }

  toggleUseFirst(brand: any, batch: any) {
    if (!this.canPin || this.pinBusy) { return; }
    const on = !batch.UseFirst;
    this.pinBusy = true;
    this.stockService.setUseFirst({
      DoctorId: Number(this.doctorId),
      ClinicId: Number(this.clinicId),
      BrandId: Number(brand.BrandId),
      BatchLot: batch.BatchLot || '',
      Expiry: batch.Expiry,
      On: on,
    }).subscribe(
      (res: any) => {
        this.pinBusy = false;
        if (res && res.IsSuccess) {
          (brand.Batches || []).forEach((b: any) => { b.UseFirst = on ? (b === batch) : (b === batch ? false : b.UseFirst); });
          this.toastService.create(on ? (batch.BatchLot + ' will be used first') : 'Use first removed', 'success');
        } else {
          this.toastService.create((res && res.Message) || 'Could not update Use first', 'danger');
        }
      },
      (err: any) => {
        this.pinBusy = false;
        const msg = err && err.error && err.error.Message ? err.error.Message : 'Could not update Use first';
        this.toastService.create(msg, 'danger');
      }
    );
  }

  onClinicChange() {
    this.expandedBrands = {};
    this.loadOverview();
  }

  async loadOverview() {
    const loading = await this.loadingController.create({ message: 'Loading stock...' });
    await loading.present();
    this.stockService.getStockOverview(this.doctorId, this.clinicId).subscribe(
      (res: any) => {
        loading.dismiss();
        if (res.IsSuccess) {
          this.brands = (res.ResponseData || []).sort((a: any, b: any) =>
            (a.BrandName || '').localeCompare(b.BrandName || '', undefined, { sensitivity: 'base' })
          );
          this.applyFilter();
        } else {
          this.toastService.create(res.Message || 'Failed to load stock', 'danger');
        }
      },
      () => {
        loading.dismiss();
        this.toastService.create('Failed to load stock', 'danger');
      }
    );
  }

  applyFilter() {
    const q = (this.searchTerm || '').toLowerCase();
    if (!q) {
      this.filteredBrands = this.brands;
      return;
    }
    this.filteredBrands = this.brands.filter((b: any) =>
      (b.BrandName || '').toLowerCase().indexOf(q) >= 0 ||
      (b.VaccineName || '').toLowerCase().indexOf(q) >= 0
    );
  }

  toggleBrand(brandId: number) {
    this.expandedBrands[brandId] = !this.expandedBrands[brandId];
  }

  isExpanded(brandId: number): boolean {
    return !!this.expandedBrands[brandId];
  }

  downloadPdf() {
    const url = environment.BASE_URL + 'stockoverview/pdf?doctorId=' + this.doctorId + '&clinicId=' + this.clinicId;
    window.open(AuthSession.withToken(url), '_blank');
  }

  formatDate(d: string): string {
    if (!d) return '—';
    return formatDay(d, 'd MMM yyyy');
  }

  isExpiringSoon(expiryStr: string): boolean {
    if (!expiryStr) return false;
    const expiry = parseDay(expiryStr);
    const t = todayDay();
    if (expiry < t) return false;
    const m = +t.substring(5, 7) - 1 + 6;
    const sixMonths = (+t.substring(0, 4) + Math.floor(m / 12)) + '-' + ('0' + (m % 12 + 1)).slice(-2) + '-' + t.substring(8, 10);
    return expiry <= sixMonths;
  }

  isExpired(expiryStr: string): boolean {
    if (!expiryStr) return false;
    return parseDay(expiryStr) < todayDay();
  }

  trackByBrandId(_index: number, brand: any): any {
    return brand.BrandId;
  }

  trackByBatchLot(index: number, batch: any): any {
    return batch.BatchLot || index;
  }
}
