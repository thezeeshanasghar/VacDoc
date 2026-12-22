import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';

export interface StockDTO {
  Id?: number;
  BrandId: number;
  BrandName?: string;
  BillId?: number;
  BillNo?: string;
  Supplier?: string;
  SupplierId?: number;
  BillDate?: Date | string;
  DoctorId?: number;
  ClinicId?: number;
  Quantity: number;
  OriginalQuantity?: number;
  StockAmount?: number;
  BatchLot?: string;
  Expiry?: Date | string;
}

export interface StockActionCaller {
  paId?: number;
  managerId?: number;
  callerUserId?: number;
  securityStamp?: string;
}

// Stub service — stock API endpoints removed pending stock module rebuild
@Injectable({ providedIn: 'root' })
export class StockService {
  private apiUrl = environment.BASE_URL;

  constructor(private http: HttpClient) {}

  // Query-string builder for the caller-identity params StockActionGuard reads server-side
  // (AdjustStock/Bill/StockTransfer/DirectSale Delete/Reverse, which take no body).
  private callerQuery(caller?: StockActionCaller, extra: string[] = []): string {
    const params = [...extra];
    if (caller && caller.paId) { params.push(`paId=${caller.paId}`); }
    if (caller && caller.managerId) { params.push(`managerId=${caller.managerId}`); }
    if (caller && caller.callerUserId) { params.push(`callerUserId=${caller.callerUserId}`); }
    if (caller && caller.securityStamp) { params.push(`securityStamp=${encodeURIComponent(caller.securityStamp)}`); }
    return params.length ? `?${params.join('&')}` : '';
  }

  getBatchLotsByBrand(brandId: number, clinicId: number): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}stock/batch-lots?brandId=${brandId}&clinicId=${clinicId}`);
  }

  getSuppliers(doctorId: number): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}supplier?doctorId=${doctorId}`);
  }

  getSalesReportFile(clinicId: number, doctorId: number, fromDate: string, toDate: string): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}stock/sales-report?clinicId=${clinicId}&doctorId=${doctorId}&from=${fromDate}&to=${toDate}`, { observe: 'response', responseType: 'blob' as 'json' });
  }

  getSalesCollectionReportFile(clinicId: number, doctorId: number, fromDate: string, toDate: string): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}stock/sales-collection-report?clinicId=${clinicId}&doctorId=${doctorId}&from=${fromDate}&to=${toDate}`, { observe: 'response', responseType: 'blob' as 'json' });
  }

  getSalesSummary(clinicId: number, doctorId: number, fromDate: string, toDate: string): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}stock/sales-summary?clinicId=${clinicId}&doctorId=${doctorId}&from=${fromDate}&to=${toDate}`);
  }

  getSalesReportLog(clinicId: number, doctorId: number, take = 5): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}stock/sales-report-log?clinicId=${clinicId}&doctorId=${doctorId}&take=${take}`);
  }

  getItemsReportFile(clinicId: number, doctorId: number, brandId: number, fromDate: any, toDate: any): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}stock/items-report?clinicId=${clinicId}&doctorId=${doctorId}&brandId=${brandId}&from=${fromDate}&to=${toDate}`, { observe: 'response', responseType: 'blob' as 'json' });
  }

  getItemsPurchaseReportFile(clinicId: number, doctorId: number, brandId: number, fromDate: any, toDate: any): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}stock/items-purchase-report?clinicId=${clinicId}&doctorId=${doctorId}&brandId=${brandId}&from=${fromDate}&to=${toDate}`, { observe: 'response', responseType: 'blob' as 'json' });
  }

  getItemsSupplierReportFile(clinicId: number, doctorId: number, supplier: string, fromDate: any, toDate: any): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}stock/items-supplier-report?clinicId=${clinicId}&doctorId=${doctorId}&supplier=${encodeURIComponent(supplier)}&from=${fromDate}&to=${toDate}`, { observe: 'response', responseType: 'blob' as 'json' });
  }

  getStockPositionReport(clinicId: number, doctorId: number, fromDate: any, toDate: any): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}stock/stock-position-report?clinicId=${clinicId}&doctorId=${doctorId}&from=${fromDate}&to=${toDate}`);
  }

  getStockPositionReportFile(clinicId: number, doctorId: number, fromDate: any, toDate: any): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}stock/stock-position-report/pdf?clinicId=${clinicId}&doctorId=${doctorId}&from=${fromDate}&to=${toDate}`, { observe: 'response', responseType: 'blob' as 'json' });
  }

  // v2 — record physical on-hand at the reset. dto = { DoctorId, ClinicId, Lines: [...] }.
  postOpeningBalance(dto: any): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}stock/opening-balance`, dto);
  }

  // BATCH_USE_FIRST_SPEC — doctor pins / un-pins one lot (BatchLot + Expiry) of a brand at a clinic.
  setUseFirst(dto: { DoctorId: number; ClinicId: number; BrandId: number; BatchLot: string; Expiry: string; On: boolean; }): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}stock/use-first`, dto);
  }

  // v2 §7 — drift audit: counter vs ledger, per brand, floored at StockPeriodStart.
  checkIntegrity(clinicId: number): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}stock/integrity?clinicId=${clinicId}`);
  }

  // v2 §7 — repair: rewrite counters from the ledger (never invents stock).
  reconcileStock(clinicId: number, brandId: number = 0): Observable<any> {
    const bq = brandId > 0 ? `&brandId=${brandId}` : '';
    return this.http.post<any>(`${this.apiUrl}stock/reconcile?clinicId=${clinicId}${bq}`, {});
  }

  getBills(doctorId: number, clinicId: number): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}bill?doctorId=${doctorId}&clinicId=${clinicId}`);
  }

  getBillById(id: number): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}bill/${id}`);
  }

  createBill(dto: any): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}bill`, dto);
  }

  reverseBill(id: number, force: boolean = false, caller?: StockActionCaller): Observable<any> {
    const qs = this.callerQuery(caller, force ? ['force=true'] : []);
    return this.http.delete<any>(`${this.apiUrl}bill/${id}/reverse${qs}`);
  }

  updateBill(id: number, dto: any): Observable<any> {
    return this.http.put<any>(`${this.apiUrl}bill/${id}`, dto);
  }

  addPayment(billId: number, dto: any): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}bill/${billId}/payment`, dto);
  }

  consumedCheck(billId: number, stockId: number): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}bill/${billId}/line/${stockId}/consumed-check`);
  }

  splitConsumed(billId: number, stockId: number): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}bill/${billId}/line/${stockId}/split-consumed`, {});
  }

  getPayments(billId: number): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}bill/${billId}/payments`);
  }

  getStockOverview(doctorId: number, clinicId: number): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}stockoverview?doctorId=${doctorId}&clinicId=${clinicId}`);
  }

  createAdjustment(dto: any): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}adjuststock`, dto);
  }

  getAdjustments(doctorId: number, clinicId: number): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}adjuststock?doctorId=${doctorId}&clinicId=${clinicId}`);
  }

  deleteAdjustment(id: number, caller?: StockActionCaller): Observable<any> {
    return this.http.delete<any>(`${this.apiUrl}adjuststock/${id}${this.callerQuery(caller)}`);
  }

  createTransfer(dto: any): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}stocktransfer`, dto);
  }

  getTransfers(doctorId: number, clinicId: number): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}stocktransfer?doctorId=${doctorId}&clinicId=${clinicId}`);
  }

  deleteTransfer(id: number, caller?: StockActionCaller): Observable<any> {
    return this.http.delete<any>(`${this.apiUrl}stocktransfer/${id}${this.callerQuery(caller)}`);
  }

  downloadTransferPdf(billId: number): Observable<any> {
    return this.http.get(`${this.apiUrl}stocktransfer/pdf?billId=${billId}`, { responseType: 'blob' });
  }

  createDirectSale(dto: any): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}directsale`, dto);
  }

  getDirectSales(doctorId: number, clinicId: number): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}directsale?doctorId=${doctorId}&clinicId=${clinicId}`);
  }

  deleteDirectSale(id: number, caller?: StockActionCaller): Observable<any> {
    return this.http.delete<any>(`${this.apiUrl}directsale/${id}${this.callerQuery(caller)}`);
  }

  downloadDirectSalePdf(saleBillNo: string): Observable<any> {
    return this.http.get(`${this.apiUrl}directsale/pdf?saleBillNo=${encodeURIComponent(saleBillNo)}`, { responseType: 'blob' });
  }

  getPendingDirectSalesForPa(paId: number): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}directsale/pending-for-pa/${paId}`);
  }

  recordDirectSalePaymentMode(saleBillNo: string, body: { PaymentMode: string; OnlineService?: string }): Observable<any> {
    return this.http.patch<any>(`${this.apiUrl}directsale/by-bill/${encodeURIComponent(saleBillNo)}/record-payment-mode`, body);
  }

  markDirectSaleDone(saleBillNo: string): Observable<any> {
    return this.http.patch<any>(`${this.apiUrl}directsale/by-bill/${encodeURIComponent(saleBillNo)}/mark-done`, {});
  }

  getCompletedDirectSalesForPa(paId: number): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}directsale/completed-for-pa/${paId}`);
  }

  confirmDirectSale(saleBillNo: string, doctorId: number, callerUserId?: number, securityStamp?: string, bankAmount?: number): Observable<any> {
    let url = `${this.apiUrl}directsale/by-bill/${encodeURIComponent(saleBillNo)}/confirm?doctorId=${doctorId}`;
    if (callerUserId) { url += `&callerUserId=${callerUserId}`; }
    if (securityStamp) { url += `&securityStamp=${encodeURIComponent(securityStamp)}`; }
    if (bankAmount !== undefined && bankAmount !== null) { url += `&bankAmount=${bankAmount}`; }
    return this.http.patch<any>(url, {});
  }
}
